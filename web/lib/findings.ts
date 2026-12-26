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
export function exactValue(v: number, unit?: Unit): string {
  // A deficit reads "−Rs 1.5 trillion": the sign before the symbol, as a real minus.
  if (unit?.unit_kind === "currency" && v < 0) return `\u2212${exactValue(-v, unit)}`;
  if (unit?.unit_kind === "currency") {
    const sym = unit.symbol ?? "";
    // Trillions, billions and millions in words: US$14.7bn, not
    // US$14,698,762,231 — and Rs 6.6 trillion, not Rs 6600.1bn. Trillion is
    // spelt out: "tn" is not an abbreviation readers here know.
    if (Math.abs(v) >= 1e12) return `${sym}${(v / 1e12).toFixed(1)} trillion`;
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

/** "up 4.1 percentage points", "down 12%", "up 2.3 years", or "unchanged". */
export function movement(from: number, to: number, unit?: Unit) {
  const diff = to - from;
  if (unit?.unit_kind === "duration") {
    // In the unit's own words: life expectancy is in years, a stay in days.
    return `${diff < 0 ? "down" : "up"} ${Math.abs(diff).toFixed(1)} ${unit.name_en.toLowerCase()}`;
  }
  // Percentage points only for a percentage. A rate per 1,000 or 100,000 is
  // a ratio too, but "down 116 points" of maternal mortality means nothing;
  // its change reads as a percentage of where it started.
  const perMille = unit?.unit_kind === "ratio" && !/^%/.test(unit.symbol ?? "%");
  const change = formatChange(from, to, perMille ? undefined : unit);
  if (!change || change.direction === "flat") return "unchanged";
  return `${change.direction} ${change.text.replace(/^[+-]/, "")}`;
}

/** A small or zero base can make relative growth obscure the actual values. */
export function baseline(base: Point, last: Point, unit?: Unit) {
  const value = exactValue(base.value, unit);
  if (
    unit?.unit_id === "per_100_people" ||
    (changeKind(unit) === "percent" && last.value >= 2 * base.value)
  ) {
    return `${value} in ${base.year}`;
  }
  return null;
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
  const earlier = baseline(base, last, unit);
  if (earlier) {
    return `${exactValue(last.value, unit)} in ${last.year}, from ${earlier}.`;
  }
  const moved = movement(base.value, last.value, unit);
  if (unit?.unit_kind === "currency") {
    const times = last.value / base.value;
    return `${exactValue(last.value, unit)} in ${last.year}, ${
      times >= 1.95 ? `${times.toFixed(1)} times` : `${moved} on`
    } the ${base.year} figure of ${exactValue(base.value, unit)}.`;
  }
  return `${formatWithUnit(last.value, unit)} in ${last.year}, ${moved} on ${base.year}.`;
}

/* ------------------------------------------------------ year on year */

/**
 * How a series' change from one point to the next is stated, by unit.
 *
 * A percentage changes in percentage points: literacy going from 70% to 72%
 * is +2.0, not +2.9%. A duration changes in its own unit, years or days. Everything else -- a
 * count, a currency, an index, a rate per 1,000 -- changes as a percentage
 * of where it was, which is the only form comparable across years of very
 * different size.
 */
type ChangeKind = "points" | "years" | "percent";

function changeKind(unit?: Unit): ChangeKind {
  if (unit?.unit_kind === "duration") return "years";
  if (unit?.unit_kind === "ratio" && /^%/.test(unit.symbol ?? "")) return "points";
  return "percent";
}

/** The column heading for a table of year-on-year changes. */
export function changeHeading(unit?: Unit): string {
  const k = changeKind(unit);
  return k === "points"
    ? "Change (percentage points)"
    : k === "years"
      ? `Change (${unit!.name_en.toLowerCase()})`
      : "Change (%)";
}

const signed = (n: number, digits: number) => {
  const fixed = Math.abs(n).toFixed(digits);
  if (Number(fixed) === 0) return (0).toFixed(digits);
  return `${n < 0 ? "\u2212" : "+"}${fixed}`;
};

/**
 * The change from `prev` to `cur`, in the unit changeHeading names. A gap
 * in the series is said, not hidden: a change over three years is not a
 * year-on-year change, and reads "+4.1 since 2019".
 */
export function changeCell(prev: Point | undefined, cur: Point, unit?: Unit): string {
  if (!prev) return "";
  const k = changeKind(unit);
  let text: string;
  if (k === "percent") {
    if (prev.value === 0) return "Not calculated";
    text = signed((cur.value / prev.value - 1) * 100, 1);
  } else {
    const d = cur.value - prev.value;
    text = signed(d, Math.abs(d) > 0 && Math.abs(d) < 0.05 ? 2 : 1);
  }
  return cur.year - prev.year === 1 ? text : `${text} since ${prev.year}`;
}
