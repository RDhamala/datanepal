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
