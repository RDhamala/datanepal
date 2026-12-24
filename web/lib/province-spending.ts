/**
 * What each province government spent, by function of government (COFOG),
 * from FCGO's consolidated financial statements, annex 2.7. Nepal's figure
 * is the seven provinces together, never federal or local spending.
 *
 * A function the statement does not print for a year (defence in 2079/80)
 * is left out, not shown as zero.
 */

import { dimensionMembers, table, type Observation } from "./data";
import { formatPeriod } from "./format";

export const PROVINCE_SPENDING = "province_government_expenditure";
export const PROVINCE_SPENDING_SOURCE = "Financial Comptroller General Office";

export type FunctionShare = { id: string; name: string; value: number };
export type SpendingYear = {
  label: string;
  periodStart: string;
  total: number;
  /** Largest first. */
  functions: FunctionShare[];
};
export type ProvinceSpending = {
  /** Oldest first. */
  years: SpendingYear[];
  latest: SpendingYear;
};

let index: Promise<Map<string, ProvinceSpending>> | undefined;
const spendingIndex = () =>
  (index ??= Promise.all([
    table<Observation>("observations.parquet"),
    dimensionMembers(),
  ]).then(([rows, members]) => {
    const names = new Map(
      members
        .filter((m) => m.dimension_id === "cofog")
        .map((m) => [m.member_id, m.name_en]),
    );
    // place -> period -> member -> value
    const cells = new Map<
      string,
      Map<string, { label: string; values: Map<string, number> }>
    >();
    for (const o of rows) {
      if (o.indicator_id !== PROVINCE_SPENDING || !o.place_id) continue;
      if (o.value_numeric == null)
        throw new Error(`Empty spending: ${o.observation_id}`);
      const member = o.dimension_key.replace(/^cofog=/, "");
      const byPeriod = cells.get(o.place_id) ?? new Map();
      const year = byPeriod.get(o.period_start) ?? {
        label: formatPeriod(o),
        values: new Map(),
      };
      year.values.set(member, o.value_numeric);
      byPeriod.set(o.period_start, year);
      cells.set(o.place_id, byPeriod);
    }
    const out = new Map<string, ProvinceSpending>();
    for (const [place, byPeriod] of cells) {
      const years = [...byPeriod.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([periodStart, { label, values }]) => {
          const total = values.get("all");
          if (total === undefined)
            throw new Error(`No total spending for ${place} ${label}`);
          return {
            label,
            periodStart,
            total,
            functions: [...values.entries()]
              .filter(([id]) => id !== "all")
              .map(([id, value]) => ({ id, name: names.get(id) ?? id, value }))
              .sort((a, b) => b.value - a.value),
          };
        });
      out.set(place, { years, latest: years.at(-1)! });
    }
    return out;
  }));

export async function provinceSpendingFor(
  placeId: string,
): Promise<ProvinceSpending | null> {
  return (await spendingIndex()).get(placeId) ?? null;
}
