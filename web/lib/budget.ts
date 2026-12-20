/**
 * Budget ratios, pure so they can be tested against fixed fixtures.
 *
 * Kept apart from BudgetSection (a server component) because these are the
 * numbers most easily wrong without anything breaking: a share computed from
 * one year's release over the next year's allocation, a division by a zero
 * allocation printing "Infinity%", or a ratio quietly capped at 100%.
 */
import type { Budget } from "./data";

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
