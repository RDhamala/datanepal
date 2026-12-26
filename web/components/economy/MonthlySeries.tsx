import { indicatorSlug, indicators, producerOf, type Indicator } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import {
  monthlySeriesFor,
  unitOf,
  yearToDateFor,
  type MonthPoint,
  type MonthlySeries,
  type YearToDate,
} from "@/lib/nrb-months";
import type { Unit } from "@/lib/types";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { Timeline } from "@/components/reader/time";
import { fiscalValue } from "@/components/economy/FiscalSeries";
import "@/app/(en)/charts.css";

/*
  Nepal Rastra Bank's latest months (ADR-0023), shared by the Economy hub and
  the indicator pages so the two cannot drift apart.

  A month is a Nepali month, named as NRB names it by the Gregorian month it
  ends in ("mid-Nov 2026"). Each point sits at its own month on the axis, so a
  month NRB did not publish breaks the line rather than being joined over.
  A fiscal year so far is always set beside the same months a year earlier,
  never beside a whole year.
*/

const MINUS = "\u2212";
const NUMBERS = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "First four months of FY 2083/84". */
export const firstMonths = (y: Pick<YearToDate, "months" | "fiscalYear">) =>
  y.months === 1
    ? `Shrawan of ${y.fiscalYear}`
    : `First ${NUMBERS[y.months]} months of ${y.fiscalYear}`;

const source = (datasetId = "nrb-cmefs") =>
  producerOf(datasetId)?.publisher ?? "Nepal Rastra Bank";

/** A month's position on the axis: months counted from year 0. */
const slot = (m: MonthPoint) =>
  Number(m.periodEnd.slice(0, 4)) * 12 + Number(m.periodEnd.slice(5, 7)) - 1;

function tableValue(v: number, unit: Unit | undefined) {
  if (unit?.unit_kind === "currency") {
    const m = formatNumber(Math.round(Math.abs(v) / 1e6));
    return v < 0 ? `${MINUS}${m}` : m;
  }
  return v < 0 ? `${MINUS}${Math.abs(v).toFixed(1)}` : v.toFixed(1);
}

function tableHeading(unit: Unit | undefined) {
  if (unit?.unit_id.startsWith("usd_")) return "US$ million";
  return unit?.symbol?.trim() || unit?.name_en || "Value";
}

/** The newest month, and the same month a year earlier. */
function findingOf(s: MonthlySeries, unit: Unit | undefined) {
  const now = `${fiscalValue(s.latest.value, unit)} at ${s.latest.label}`;
  const was = s.yearEarlier
    ? ` A year earlier, ${fiscalValue(s.yearEarlier.value, unit)}.`
    : "";
  return `${now}${s.latest.status === "actual" ? "" : `, ${s.latest.status}`}.${was}`;
}

export function MonthlySeriesChart({
  indicator: ind,
  series,
  unit,
  title,
}: {
  indicator: Indicator;
  series: MonthlySeries;
  unit: Unit | undefined;
  title: string;
}) {
  const heading = tableHeading(unit);
  const missing =
    slot(series.latest) - slot(series.months[0]) + 1 - series.months.length;
  const partAt = (end: string) =>
    series.parts.map((p) => {
      const v = p.months.find((m) => m.periodEnd === end);
      return v ? tableValue(v.value, unit) : "–";
    });
  return (
    <ChartFrame
      title={title}
      finding={findingOf(series, unit)}
      accent={readerBlue}
      source={source()}
      about={
        <>
          Nepali months, named by the month they end in.
          {missing > 0 &&
            ` ${capital(NUMBERS[missing] ?? String(missing))} ${missing === 1 ? "month is" : "months are"} not published, so the line breaks there.`}
        </>
      }
      table={
        <KitTable
          caption={`${ind.name_en}, Nepal, by Nepali month (${heading})`}
          columns={[
            { label: "Month ending" },
            {
              label: series.parts.length ? `Overall (${heading})` : heading,
              numeric: true,
            },
            ...series.parts.map((p) => ({ label: p.name, numeric: true })),
            { label: "Status" },
          ]}
          rows={[...series.months].reverse().map((m) => ({
            key: m.periodEnd,
            cells: [
              m.label,
              tableValue(m.value, unit),
              ...partAt(m.periodEnd),
              capital(m.status),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <Timeline
          name={`${ind.name_en}, Nepal, by month`}
          style="line"
          status="actual"
          points={series.months.map((m) => ({
            label: m.label,
            tick: m.label.replace("mid-", ""),
            status: m.status,
            year: slot(m),
            value: m.value,
            text: fiscalValue(m.value, unit),
          }))}
        />
      </div>
    </ChartFrame>
  );
}

/** The series and its unit, ready for a chart; null when it is not one. */
export async function monthlyChartData(indicatorId: string) {
  const [series, inds] = await Promise.all([
    monthlySeriesFor(indicatorId),
    indicators(),
  ]);
  const indicator = inds.find((i) => i.indicator_id === indicatorId);
  if (!series || !indicator) return null;
  return { indicator, series, unit: await unitOf(series.unitId) };
}

/** The fiscal year so far for each series that has one, in the order asked. */
export async function yearToDateRows(ids: string[]) {
  const inds = await indicators();
  const rows = await Promise.all(
    ids.map(async (id) => {
      const y = await yearToDateFor(id);
      const ind = inds.find((i) => i.indicator_id === id);
      if (!y || !ind) return null;
      return { y, ind, unit: await unitOf(y.unitId) };
    }),
  );
  return rows.filter((r): r is NonNullable<typeof r> => r != null);
}

/** Percentage change on the same months a year earlier; none across a sign. */
function change(y: YearToDate) {
  const p = y.previous?.value;
  if (p == null || p <= 0 || y.value < 0) return "–";
  const c = (100 * (y.value - p)) / p;
  return `${c < 0 ? MINUS : "+"}${Math.abs(c).toFixed(1)}%`;
}

/**
 * The fiscal year so far beside the same months a year earlier. A series
 * a month behind the others says so in its own row.
 */
export function YearToDateTable({
  rows,
}: {
  rows: Awaited<ReturnType<typeof yearToDateRows>>;
}) {
  if (!rows.length) return null;
  const { y: first } = rows[0];
  const prevYear = first.previous?.fiscalYear;
  const caption = `The fiscal year so far, Nepal: ${firstMonths(first)}, to ${first.through}`;
  const name = ({ y, ind }: (typeof rows)[number], short: boolean) => (
    <span key="name">
      <a href={`/indicators/${indicatorSlug(ind.indicator_id)}/`}>
        {ind.short_name_en ?? ind.name_en}
      </a>
      {(y.months !== first.months || y.fiscalYear !== first.fiscalYear) && (
        <span className="text-ink-soft block text-[12px]">
          {y.fiscalYear !== first.fiscalYear
            ? `${firstMonths(y)}, to ${y.through}`
            : short
              ? `To ${y.through.replace(/^mid-(\w{3})\w*/, "mid-$1")}`
              : `To ${y.through}: a month behind`}
        </span>
      )}
    </span>
  );
  const value = (v: number, unit: Unit | undefined, key: string) => (
    <span key={key} className="whitespace-nowrap">
      {fiscalValue(v, unit)}
    </span>
  );
  const changeCell = (y: YearToDate) => (
    <span key="change" className="whitespace-nowrap">
      {change(y)}
    </span>
  );
  return (
    <div>
      <p className="text-ink-soft mb-3 text-[13px]">
        {firstMonths(first)} to {first.through}
        {prevYear ? `, against the same months of ${prevYear}` : ""}.
        {first.status !== "actual" && " Provisional."}
      </p>
      {/* Both are in the page and CSS picks one, so nothing moves on load. On
          a phone the earlier year folds under this one rather than taking a
          column the screen cannot spare. */}
      <div className="hidden sm:block">
        <KitTable
          caption={caption}
          columns={[
            { label: "Series" },
            { label: first.fiscalYear, numeric: true },
            ...(prevYear ? [{ label: prevYear, numeric: true }] : []),
            { label: "Change", numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: r.ind.indicator_id,
            cells: [
              name(r, false),
              value(r.y.value, r.unit, "now"),
              ...(prevYear
                ? [
                    r.y.previous ? (
                      value(r.y.previous.value, r.unit, "then")
                    ) : (
                      <span key="then">–</span>
                    ),
                  ]
                : []),
              changeCell(r.y),
            ],
          }))}
        />
      </div>
      <div className="sm:hidden">
        <KitTable
          caption={caption}
          columns={[
            { label: "Series" },
            { label: first.fiscalYear, numeric: true },
            { label: "Change", numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: r.ind.indicator_id,
            cells: [
              name(r, true),
              <span key="now" className="whitespace-nowrap">
                {fiscalValue(r.y.value, r.unit)}
                {r.y.previous && (
                  <span className="text-ink-soft block text-[12px]">
                    from {fiscalValue(r.y.previous.value, r.unit)}
                  </span>
                )}
              </span>,
              changeCell(r.y),
            ],
          }))}
        />
      </div>
    </div>
  );
}

const YEAR_TO_DATE = [
  "workers_remittances_npr",
  "merchandise_exports_npr",
  "merchandise_imports_npr",
  "merchandise_trade_balance_npr",
  "current_account_balance_npr",
  "balance_of_payments_npr",
];
const MONTHLY = [
  { id: "cpi_inflation_monthly", title: "Inflation on a year earlier" },
  { id: "foreign_exchange_reserves_usd", title: "Foreign exchange reserves" },
];

/** The Economy hub's newest figures: the year so far, then prices and reserves. */
export async function LatestMonthsSection() {
  const [ytd, charts] = await Promise.all([
    yearToDateRows(YEAR_TO_DATE),
    Promise.all(
      MONTHLY.map(async (c) => {
        const data = await monthlyChartData(c.id);
        return data && { ...data, title: c.title };
      }),
    ).then((cs) => cs.filter((c): c is NonNullable<typeof c> => c != null)),
  ]);
  if (!ytd.length && !charts.length) return null;
  return (
    <Section
      id="latest"
      title="The latest months"
      sub="Nepal Rastra Bank’s monthly figures."
    >
      <div className="max-w-3xl">
        <YearToDateTable rows={ytd} />
      </div>
      {charts.length > 0 && (
        <div className="mt-14 grid gap-x-14 gap-y-16 lg:grid-cols-2">
          {charts.map((c) => (
            <MonthlySeriesChart key={c.indicator.indicator_id} {...c} />
          ))}
        </div>
      )}
    </Section>
  );
}
