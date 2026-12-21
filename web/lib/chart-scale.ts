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

export function lineDomain(id: string, min: number, max: number, ratio: boolean) {
  const pad = (max - min) * 0.12;
  const lo = min < 0 ? min - pad : ratio ? Math.max(0, min - pad) : 0;
  const hi = max + (pad || 1);
  // Limit padding only. Never clip an observation, even an unexpected one.
  if (shares.has(id) && min >= 0 && max <= 100) {
    return [Math.min(lo, 99), Math.min(hi, 100)];
  }
  return [lo, hi];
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

/**
 * Round gridlines for a value axis, and the domain widened to meet them.
 *
 * The line charts labelled their axis with the bottom, middle and top of the
 * padded data range, so GDP per capita read "0 / 857 / 1.7k" and remittances
 * "16.2% / 32.3%". A reader compares against gridlines; they should be
 * numbers people say. Steps are 1, 2, 2.5 or 5 times a power of ten, chosen
 * for at most `max` intervals. The domain only ever grows, so no
 * observation is clipped; a 0-100 share is never pushed past 100.
 */
export function niceTicks(lo: number, hi: number, max = 4) {
  if (!(hi > lo)) return { lo, hi, ticks: [lo] };
  const raw = (hi - lo) / max;
  const mag = 10 ** Math.floor(Math.log10(raw));
  // The smallest round step whose rounded-out domain fits in `max` gaps.
  const step = [1, 2, 2.5, 5, 10, 20]
    .map((m) => m * mag)
    .find((s) => Math.ceil(hi / s - 1e-9) - Math.floor(lo / s + 1e-9) <= max)!;
  const round = (v: number) => Math.round(v / step) * step;
  let nlo = Math.floor(lo / step + 1e-9) * step;
  let nhi = Math.ceil(hi / step - 1e-9) * step;
  if (hi <= 100 && nhi > 100) nhi = 100;
  if (lo >= 0 && nlo < 0) nlo = 0;
  const ticks: number[] = [];
  for (let t = nlo; t <= nhi + step * 1e-9; t += step) ticks.push(round(t));
  if (ticks.at(-1)! < nhi) ticks.push(nhi);
  return { lo: nlo, hi: nhi, ticks };
}

/**
 * Years where a series changes for reasons other than the thing it measures.
 *
 * Remittances go from 2.5% of GDP in 2001 to 11.2% in 2002, and mobile
 * subscriptions fall from 118 to 100 per 100 people in 2024. Drawn as plain
 * lines, both read as events. Each is marked on the chart with a one-line
 * note, and the note says only what the source supports.
 */
const REMITTANCE_BREAK = {
  year: 2002,
  note: "2002 jump is partly a change in how remittances were recorded.",
};
export const SERIES_BREAKS: Record<string, { year: number; note: string }[]> = {
  remittances_received_usd: [REMITTANCE_BREAK],
  remittances_percent_gdp: [REMITTANCE_BREAK],
  mobile_subscriptions_per100: [
    {
      year: 2024,
      note: "2024 fall is in subscriptions counted; the source gives no reason.",
    },
  ],
};

/** Breaks that fall inside a plotted range, i.e. after its first year. */
export function breaksIn(indicatorId: string, minYear: number, maxYear: number) {
  return (SERIES_BREAKS[indicatorId] ?? []).filter(
    (b) => b.year > minYear && b.year <= maxYear,
  );
}
