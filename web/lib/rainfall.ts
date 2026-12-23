/** "3% above average", from the figures as printed. */
export function againstAverage(mm: number, average: number): string {
  const d = Math.round((100 * (mm - average)) / average);
  return d === 0
    ? "about average"
    : `${Math.abs(d)}% ${d > 0 ? "above" : "below"} average`;
}
