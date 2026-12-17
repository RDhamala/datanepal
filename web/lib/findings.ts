/**
 * Finding lines, computed from the data they sit above.
 *
 * The homepage, indicator pages and topic hubs all caption the same national
 * series. One wording function keeps "up 4.1 points on 2013" from being
 * phrased three ways, and keeps every sentence derived rather than written.
 */

import { formatChange, formatNumber, formatWithUnit } from "./format";
import type { Unit } from "./types";

type Point = { year: number; value: number };

/** Full figures for a headline: US$1,536, not the axis's US$1.5k; US$14.7bn for billions. */
export function exactValue(v: number, unit?: Unit) {
  if (unit?.unit_kind === "currency") {
    const sym = unit.symbol ?? "";
    // Trillions, billions and millions in words: US$14.7bn, not
    // US$14,698,762,231 — and Rs 6.6tn, not Rs 6600.1bn.
    if (Math.abs(v) >= 1e12) return `${sym}${(v / 1e12).toFixed(1)}tn`;
    if (Math.abs(v) >= 1e9) return `${sym}${(v / 1e9).toFixed(1)}bn`;
    if (Math.abs(v) >= 1e6) return `${sym}${(v / 1e6).toFixed(1)}m`;
    return v >= 100 ? `${sym}${formatNumber(Math.round(v))}` : `${sym}${v.toFixed(2)}`;
  }
  return formatWithUnit(v, unit);
}

/** The point ten years before the last, or the first point if the series is shorter. */
export function tenYearBase(points: Point[]) {
  const last = points.at(-1);
  if (!last) return undefined;
  return points.find((p) => p.year === last.year - 10) ?? points[0];
}

/** "up 4.1 points", "down 12%", "up 2.3 years", or "unchanged". */
export function movement(from: number, to: number, unit?: Unit) {
  const diff = to - from;
  if (unit?.unit_kind === "duration") {
    return `${diff < 0 ? "down" : "up"} ${Math.abs(diff).toFixed(1)} years`;
  }
  // Percentage points only for a percentage. A rate per 1,000 or 100,000 is
  // a ratio too, but "down 116 points" of maternal mortality means nothing;
  // its change reads as a percentage of where it started.
  const perMille = unit?.unit_kind === "ratio" && !/^%/.test(unit.symbol ?? "%");
  const change = formatChange(from, to, perMille ? undefined : unit);
  if (!change || change.direction === "flat") return "unchanged";
  return `${change.direction} ${change.text.replace(/^[+-]/, "").replace(" pp", " points")}`;
}

/**
 * One sentence on how a national series has moved over ten years.
 *
 * Inflation is the exception: a rate of change compared with its own earlier
 * value says little, so it is set against its ten-year average instead.
 */
export function trendFinding(indicatorId: string, points: Point[], unit?: Unit) {
  const last = points.at(-1);
  if (!last) return undefined;
  if (indicatorId === "cpi_inflation_annual") {
    const recent = points.slice(-10);
    const avg = recent.reduce((s, p) => s + p.value, 0) / recent.length;
    return `Prices rose ${last.value.toFixed(1)}% in ${last.year}, against an average of ${avg.toFixed(1)}% over the ${recent.length} years to then.`;
  }
  const base = tenYearBase(points)!;
  const moved = movement(base.value, last.value, unit);
  if (unit?.unit_kind === "currency") {
    const times = last.value / base.value;
    return `${exactValue(last.value, unit)} in ${last.year}, ${
      times >= 1.95 ? `${times.toFixed(1)} times` : `${moved} on`
    } the ${base.year} figure of ${exactValue(base.value, unit)}.`;
  }
  return `${formatWithUnit(last.value, unit)} in ${last.year}, ${moved} on ${base.year}.`;
}
