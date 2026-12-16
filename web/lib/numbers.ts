/**
 * The site's number formatting, through one door: grouping, decimals, the
 * compact form, years, ordinals and values with their unit.
 *
 * This was the English half of a two-edition formatter until the Nepali
 * edition was withdrawn (ADR-0014). Components take `numbers` rather than
 * calling lib/format directly so that a chart, its tooltip and its table
 * write one figure the same way.
 */

import { formatCompact, formatNumber, formatWithUnit } from "./format";
import { ordinal } from "../components/kit/ordinal";
import type { Unit } from "./types";

export type Numbers = {
  /** A whole number with grouping: 29,164,578. */
  int(n: number | null | undefined): string;
  /** Fixed decimals: 75.8. */
  fixed(n: number, dp: number): string;
  /** Short form for axes and tiles: 29.2M. */
  compact(n: number): string;
  /** A year, never grouped. */
  year(y: number | string): string;
  /** 109th. */
  ordinal(n: number): string;
  /** A value with its unit. */
  withUnit(value: number, unit: Unit | undefined): string;
};

export const numbers: Numbers = {
  int: formatNumber,
  fixed: (n, dp) => n.toFixed(dp),
  compact: formatCompact,
  year: (y) => String(y),
  ordinal,
  withUnit: formatWithUnit,
};
