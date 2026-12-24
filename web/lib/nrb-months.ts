import {
  country,
  dimensionMembers,
  table,
  units,
  type Observation,
  type Unit,
} from "./data";
import {
  fiscalMonthNumber,
  fiscalYearLabel,
  formatPeriod,
  monthEndLabel,
} from "./format";

/*
  Nepal Rastra Bank's latest months (dataset nrb-cmefs, ADR-0023): CPI change
  on a year earlier and foreign exchange reserves by Nepali month, and the
  fiscal year so far for remittances, trade and the balance of payments.

  Both period types are held from every generic accessor (HELD_PERIOD_TYPES
  in lib/data.ts), so these are the only readers. A Nepali month runs from
  mid-month to mid-month and is labelled by the month it ends in; a year so
  far is labelled with how many months it holds, and compared only with the
  same months a year earlier.
*/

const DATASET = "nrb-cmefs";

const isAggregateKey = (key: string) =>
  key === "none" || key.split("|").every((kv) => kv.endsWith("=all"));

let rowsByIndicator: Promise<Map<string, Observation[]>> | undefined;
const nrbRows = () =>
  (rowsByIndicator ??= Promise.all([
    table<Observation>("observations.parquet"),
    country(),
  ]).then(([rows, np]) => {
    const by = new Map<string, Observation[]>();
    for (const o of rows) {
      if (o.dataset_id !== DATASET || o.place_id !== np?.place_id) continue;
      if (o.value_numeric == null) continue;
      if (o.period_type !== "month" && o.period_type !== "fiscal_year_to_date")
        continue;
      by.set(o.indicator_id, [...(by.get(o.indicator_id) ?? []), o]);
    }
    return by;
  }));

export type MonthPoint = {
  /** "mid-Nov 2026": the Gregorian month the Nepali month ends in. */
  label: string;
  periodEnd: string;
  value: number;
  status: string;
};

export type MonthlySeries = {
  indicatorId: string;
  unitId: string;
  /** Oldest first; the row with no dimension, or every dimension at `all`. */
  months: MonthPoint[];
  latest: MonthPoint;
  /** The same month a year earlier, where published. */
  yearEarlier: MonthPoint | null;
  /** Members published beside it (CPI's food and non-food), never summed. */
  parts: { memberId: string; name: string; months: MonthPoint[] }[];
};

/** One national series by Nepali month, or null for an indicator with none. */
export async function monthlySeriesFor(
  indicatorId: string,
): Promise<MonthlySeries | null> {
  const rows = ((await nrbRows()).get(indicatorId) ?? []).filter(
    (o) => o.period_type === "month",
  );
  if (!rows.length) return null;
  const point = (o: Observation): MonthPoint => ({
    label: formatPeriod(o),
    periodEnd: o.period_end,
    value: o.value_numeric!,
    status: o.status,
  });
  const byEnd = (a: Observation, b: Observation) =>
    a.period_end.localeCompare(b.period_end);
  const months = rows
    .filter((o) => isAggregateKey(o.dimension_key))
    .sort(byEnd)
    .map(point);
  if (!months.length) return null;
  const latest = months.at(-1)!;
  const yearAgo = `${Number(latest.periodEnd.slice(0, 4)) - 1}${latest.periodEnd.slice(4, 7)}`;
  const names = new Map(
    (await dimensionMembers()).map((m) => [
      `${m.dimension_id}=${m.member_id}`,
      m.name_en,
    ]),
  );
  const parts = new Map<string, Observation[]>();
  for (const o of rows) {
    if (isAggregateKey(o.dimension_key) || o.dimension_key.includes("|")) continue;
    parts.set(o.dimension_key, [...(parts.get(o.dimension_key) ?? []), o]);
  }
  return {
    indicatorId,
    unitId: rows[0].unit_id,
    months,
    latest,
    yearEarlier: months.find((m) => m.periodEnd.startsWith(yearAgo)) ?? null,
    parts: [...parts].map(([key, list]) => ({
      memberId: key.split("=")[1],
      name: names.get(key) ?? key.split("=")[1],
      months: list.sort(byEnd).map(point),
    })),
  };
}

export type YearToDate = {
  indicatorId: string;
  unitId: string;
  /** Months of the fiscal year covered: 4 for Shrawan to Kartik. */
  months: number;
  /** "FY 2083/84". */
  fiscalYear: string;
  /** "mid-November 2026". */
  through: string;
  value: number;
  status: string;
  /** The same months of the year before, where published. */
  previous: { fiscalYear: string; value: number; status: string } | null;
};

/*
  The newest fiscal year so far, beside the same months a year earlier. Null
  for an indicator without one. A year so far never reaches twelve months:
  the pipeline publishes the whole year instead (assert_nrb_cmefs_published).
*/
export async function yearToDateFor(indicatorId: string): Promise<YearToDate | null> {
  const ytd = ((await nrbRows()).get(indicatorId) ?? [])
    .filter(
      (o) => o.period_type === "fiscal_year_to_date" && isAggregateKey(o.dimension_key),
    )
    .sort((a, b) => a.period_end.localeCompare(b.period_end));
  const latest = ytd.at(-1);
  if (!latest) return null;
  const n = fiscalMonthNumber(latest.period_end);
  const prevStart = ytd
    .map((o) => o.period_start)
    .filter((d) => d < latest.period_start)
    .sort()
    .at(-1);
  const prev = ytd.find(
    (o) => o.period_start === prevStart && fiscalMonthNumber(o.period_end) === n,
  );
  return {
    indicatorId,
    unitId: latest.unit_id,
    months: n,
    fiscalYear: `FY ${fiscalYearLabel(latest.period_start)}`,
    through: monthEndLabel(latest.period_end, "long"),
    value: latest.value_numeric!,
    status: latest.status,
    previous: prev
      ? {
          fiscalYear: `FY ${fiscalYearLabel(prev.period_start)}`,
          value: prev.value_numeric!,
          status: prev.status,
        }
      : null,
  };
}

/** The unit a series is published in, with rupees written "Rs" for English pages. */
export async function unitOf(unitId: string): Promise<Unit | undefined> {
  const u = (await units()).find((x) => x.unit_id === unitId);
  return u && u.unit_id.startsWith("npr_") ? { ...u, symbol: "Rs " } : u;
}
