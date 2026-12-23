/** An estimate and the range it is likely to lie in (ADR-0017). */
type Range = { value: number; low: number; high: number };

/** Above or below Nepal only where the two ranges do not overlap. */
export function againstNepal(rate: Range, nepal: Range): "above" | "below" | "unclear" {
  if (rate.low > nepal.high) return "above";
  if (rate.high < nepal.low) return "below";
  return "unclear";
}
