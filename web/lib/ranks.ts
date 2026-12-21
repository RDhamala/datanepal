/** Competition ranking. Tied values share a position, gaps follow ties,
 * and absent observations do not contribute to the denominator. */
export function competitionRanks(rows: { id: string; value?: number }[]) {
  const ranks = new Map<string, number>();
  const ordered = rows
    .filter((r) => Number.isFinite(r.value))
    .sort((a, b) => b.value! - a.value!);
  let previous: number | undefined;
  let rank = 0;
  for (const { id, value } of ordered) {
    if (value !== previous) rank = ranks.size + 1;
    ranks.set(id, rank);
    previous = value;
  }
  return ranks;
}
