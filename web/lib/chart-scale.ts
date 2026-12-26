// Shares have a natural ceiling. A percent symbol alone is insufficient:
// growth, debt/GDP and the female-to-male participation ratio can exceed 100.
const shares = new Set([
  "agricultural_land_pct",
  "agriculture_employment_pct",
  "clean_cooking_fuel_access_pct",
  "electricity_access_pct",
  "forest_area_pct",
  "hor_pr_vote_share_pct",
  "immunization_dpt_rate",
  "internet_users_pct",
  "labor_force_participation_rate",
  "literacy_rate",
  "protected_areas_pct",
  "unemployment_rate",
]);

export function lineDomain(
  id: string,
  min: number,
  max: number,
  ratio: boolean,
): [number, number] {
  const pad = (max - min) * 0.12;
  const lo = min < 0 ? min - pad : ratio ? Math.max(0, min - pad) : 0;
  const hi = max + (pad || 1);
  // Limit padding only. Never clip an observation, even an unexpected one.
  if (shares.has(id) && min >= 0 && max <= 100) {
    return [Math.min(lo, 99), Math.min(hi, 100)];
  }
  return [lo, hi];
}

/**
 * A value axis with round tick values, widened to the ticks at either end.
 *
 * The line charts used to label the data's own range -- low, middle, high --
 * so the Infrastructure hub's axis read 8.3%, 54.1%, 100%. A reader cannot
 * interpolate between numbers like that. Ticks here step by 1, 2, 2.5 or 5
 * times a power of ten, and the domain grows outward to the nearest tick so
 * the gridlines sit at the ends of the plot. At most `maxTicks` lines are
 * drawn (`GRID.maxTicks` in lib/viz.ts).
 *
 * Widening never crosses zero or 100 when the domain did not already, so a
 * share stays within 0 to 100 and a positive series never gains a negative
 * gridline: 100 is a multiple of every candidate step up to 50, and the floor
 * of a non-negative number is non-negative.
 */
export function niceAxis(
  lo: number,
  hi: number,
  maxTicks = 4,
): { lo: number; hi: number; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
    return { lo, hi, ticks: [lo, hi].filter(Number.isFinite) };
  }
  const intervals = Math.max(1, maxTicks - 1);
  let k = Math.floor(Math.log10((hi - lo) / intervals)) - 1;
  for (; ; k++) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * 10 ** k;
      const first = Math.floor(lo / step + 1e-9);
      const last = Math.ceil(hi / step - 1e-9);
      if (last - first <= intervals) {
        const ticks: number[] = [];
        for (let i = first; i <= last; i++)
          ticks.push(Number((i * step).toPrecision(12)));
        return { lo: ticks[0], hi: ticks[ticks.length - 1], ticks };
      }
    }
  }
}

/**
 * Labels for a set of evenly spaced ticks, compact but never rounded into
 * each other: steps of 0.25 read 0.25, 0.5, 0.75 rather than formatCompact's
 * 0.3, 0.5, 0.8, and steps of 2.5k read 2.5k, 5k, 7.5k.
 */
export function formatTicks(ticks: number[]): string[] {
  const top = Math.max(...ticks.map(Math.abs));
  const [scale, suffix] =
    top >= 1e12
      ? [1e12, "T"]
      : top >= 1e9
        ? [1e9, "B"]
        : top >= 1e6
          ? [1e6, "M"]
          : top >= 1e3
            ? [1e3, "k"]
            : [1, ""];
  for (let d = 0; d <= 4; d++) {
    const exact = ticks.every(
      (t) => Math.abs(Number((t / scale).toFixed(d)) - t / scale) < 1e-9,
    );
    if (exact || d === 4) {
      return ticks.map((t) => (t === 0 ? "0" : `${(t / scale).toFixed(d)}${suffix}`));
    }
  }
  return ticks.map(String);
}

// Limit interior year labels to ones with clear space on both sides.
export function yearLabels(start: number, end: number, width: number) {
  const step =
    [1, 2, 5, 10, 20, 25, 50, 100].find(
      (d) => (d * width) / Math.max(1, end - start) >= 74,
    ) ?? 100;
  const out = [start];
  for (let t = Math.ceil(start / step) * step; t < end; t += step) {
    if ((Math.min(t - start, end - t) * width) / (end - start) >= 54) out.push(t);
  }
  return [...out, end];
}

export function annualLine<T>(
  points: T[],
  year: (p: T) => number,
  x: (p: T) => number,
  y: (p: T) => number,
) {
  return points
    .map((p, i) => {
      const join = i > 0 && year(p) === year(points[i - 1]) + 1;
      return (join ? "L" : "M") + x(p) + "," + y(p);
    })
    .join("");
}

/** Start only at reported years, with at least two values to compare. */
export function rangeStarts(history: { year: number }[]) {
  const last = history.at(-1)?.year;
  if (last == null) return [];
  const starts = [history[0].year];
  for (const span of [20, 10]) {
    const point = history.find((p) => p.year >= last - span);
    if (point && point.year < last && !starts.includes(point.year))
      starts.push(point.year);
  }
  return starts;
}
