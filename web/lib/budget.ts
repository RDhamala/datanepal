/**
 * Budget ratios, pure so they can be tested against fixed fixtures.
 *
 * Kept apart from BudgetSection (a server component) because these are the
 * numbers most easily wrong without anything breaking: a share computed from
 * one year's release over the next year's allocation, a division by a zero
 * allocation printing "Infinity%", or a ratio quietly capped at 100%.
 */
import type { Budget, BudgetYear } from "./data";

/**
 * Release ÷ allocation for the latest year that has both, in percent. Both
 * amounts are the same fiscal year's, unrounded; a missing or zero
 * allocation gives null rather than Infinity; and the ratio is never capped,
 * because a release above its allocation is a real outcome.
 */
export const shareOf = (b: Pick<Budget, "releasedYear"> | null) =>
  b?.releasedYear && b.releasedYear.released != null && b.releasedYear.allocated > 0
    ? (b.releasedYear.released / b.releasedYear.allocated) * 100
    : null;

/** Federal grants released ÷ total spent, for the latest year with both. */
export const grantsToSpending = (b: Pick<Budget, "spentYear"> | null) => {
  const y = b?.spentYear;
  return y && y.spent && y.released != null ? (y.released / y.spent) * 100 : null;
};

/**
 * Allocations where the two publishers disagree about the budget itself.
 *
 * The share released is FCGO's release over MoF's allocation. For Phungling in
 * FY 2081/82 the MoF transfer book says 10,038 lakh and FCGO's ledger says an
 * original budget of 4,802.55 lakh; over the first, its release read 41.8%
 * and the page headlined it as the lowest in Nepal (audit of 21 December
 * 2026, F2). Over FCGO's own budget it is 87.4%. Both are published as their
 * sources print them; the page shows both and keeps the share out of the
 * national range. transform/tests/assert_mof_allocations_agree_with_fcgo.sql
 * fails the build on any new disagreement wider than 1.5x, and
 * tests/test_budget_documents.py keeps that list and this one in step.
 */
export const ALLOCATION_DISAGREEMENTS: readonly {
  placeId: string;
  /** OCHA P-code, the key the dbt test uses. */
  pcode: string;
  /** "FY 2081/82", as BudgetYear.label. */
  label: string;
  /** FCGO's original budget for the year, in rupees. */
  fcgoOriginalBudget: number;
}[] = [
  {
    placeId: "pl_300c8d7544de",
    pcode: "NP0101301",
    label: "FY 2081/82",
    fcgoOriginalBudget: 480_255_000,
  },
];

export type ReleaseCaveat = {
  kind: "publishers-disagree" | "over-allocation";
  /** One clause, for a figure tile. */
  short: string;
  /** The full explanation, for a note beside the chart. */
  text: string;
  /** Release over FCGO's own original budget, where the publishers disagree. */
  shareOfFcgoBudget?: number;
};

/** Rs 480.3 million, Rs 1.2 billion: the scale the Nepali press writes in. */
export function rupees(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `Rs ${(n / 1e12).toFixed(abs >= 1e14 ? 0 : 2)} trillion`;
  if (abs >= 1e9) return `Rs ${(n / 1e9).toFixed(abs >= 1e11 ? 0 : 1)} billion`;
  if (abs >= 1e6) return `Rs ${(n / 1e6).toFixed(1)} million`;
  return `Rs ${Math.round(n).toLocaleString("en-US")}`;
}

/**
 * The caveat a share released needs before anyone quotes it, or null.
 *
 * Publishers disagree: see ALLOCATION_DISAGREEMENTS. Above 100%: MoF's
 * allocation is the budget as first passed, and FCGO releases against the
 * budget as revised during the year. Against FCGO's revised budget no local
 * government was released more than 100% in FY 2079/80 or FY 2081/82 (the
 * highest is 98.3%), checked against the warehouse on 21 December 2026.
 */
export function releaseCaveat(
  placeId: string,
  y: Pick<BudgetYear, "allocated" | "released" | "label">,
): ReleaseCaveat | null {
  if (y.released == null || !(y.allocated > 0)) return null;
  const d = ALLOCATION_DISAGREEMENTS.find(
    (d) => d.placeId === placeId && d.label === y.label,
  );
  if (d) {
    const share = (y.released / d.fcgoOriginalBudget) * 100;
    return {
      kind: "publishers-disagree",
      short: `${share.toFixed(1)}% of FCGO's budget figure`,
      text: `MoF allocates ${rupees(y.allocated)}, FCGO records ${rupees(d.fcgoOriginalBudget)}: ${share.toFixed(1)}% released against FCGO's figure.`,
      shareOfFcgoBudget: share,
    };
  }
  if (y.released > y.allocated)
    return {
      kind: "over-allocation",
      short: "Budget raised during the year",
      text: "Above 100% because the budget was raised during the year.",
    };
  return null;
}
