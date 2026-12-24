import { country, dimensionMembers, table, type Observation } from "./data";
import { fiscalMonthNumber, fiscalYearLabel, monthEndLabel } from "./format";

/*
  The Department of Customs' trade by partner and by HS chapter
  (customs-foreign-trade), for the newest fiscal year so far. Its periods are
  held from every generic accessor (HELD_PERIOD_TYPES), so this is its only
  reader. Only the parts are published, never a total: the page's totals are
  NRB's, which for the year so far are the same figures
  (assert_customs_trade_published). The whole a share is taken of is the sum
  of the parts, and the build fails if partners and chapters disagree on it.
*/

const DATASET = "customs-foreign-trade";
export const CUSTOMS_IMPORTS = "customs_imports_npr";
export const CUSTOMS_EXPORTS = "customs_exports_npr";

export type TradePart = { memberId: string; name: string; value: number };

export type CustomsSplit = {
  indicatorId: string;
  /** "first 5 months of FY 2083/84". */
  label: string;
  /** "mid-December 2026". */
  through: string;
  status: string;
  /** Largest first, every partner Customs names, groups included. */
  partners: TradePart[];
  /** Largest first, every HS chapter. */
  chapters: TradePart[];
  whole: number;
};

export async function customsSplitFor(
  indicatorId: string,
): Promise<CustomsSplit | null> {
  const [rows, np, members] = await Promise.all([
    table<Observation>("observations.parquet"),
    country(),
    dimensionMembers(),
  ]);
  const mine = rows.filter(
    (o) =>
      o.dataset_id === DATASET &&
      o.indicator_id === indicatorId &&
      o.place_id === np?.place_id &&
      o.value_numeric != null,
  );
  const newest = mine
    .map((o) => o.period_end)
    .sort()
    .at(-1);
  if (!newest) return null;
  const latest = mine.filter((o) => o.period_end === newest);
  const names = new Map(
    members.map((m) => [`${m.dimension_id}=${m.member_id}`, m.name_en]),
  );
  const parts = (axis: string): TradePart[] =>
    latest
      .flatMap((o) => {
        const kv = o.dimension_key.split("|").find((p) => p.startsWith(`${axis}=`));
        const id = kv?.split("=")[1];
        if (!kv || !id || id === "all") return [];
        return [{ memberId: id, name: names.get(kv) ?? id, value: o.value_numeric! }];
      })
      .sort((a, b) => b.value - a.value);
  const partners = parts("partner_country");
  const chapters = parts("hs_chapter");
  const sum = (p: TradePart[]) => p.reduce((n, x) => n + x.value, 0);
  const whole = sum(partners);
  // Rs 1,000 a part: the pipeline rounds each to the rupee.
  if (Math.abs(sum(chapters) - whole) > 1e3 * (chapters.length + partners.length))
    throw new Error(`${indicatorId}: partners and chapters add up to different wholes`);
  const months = fiscalMonthNumber(newest);
  const fy = `FY ${fiscalYearLabel(latest[0].period_start)}`;
  return {
    indicatorId,
    label:
      latest[0].period_type === "fiscal_year"
        ? fy
        : `first ${months} month${months === 1 ? "" : "s"} of ${fy}`,
    through: monthEndLabel(newest, "long"),
    status: latest[0].status,
    partners,
    chapters,
    whole,
  };
}

/** The largest `keep`, and the rest pooled under `rest`. */
export function topParts(parts: TradePart[], keep: number, rest: string): TradePart[] {
  if (parts.length <= keep + 1) return parts;
  const others = parts.slice(keep).reduce((n, p) => n + p.value, 0);
  return [...parts.slice(0, keep), { memberId: "rest", name: rest, value: others }];
}
