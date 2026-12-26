import {
  census,
  censusStory,
  fiscalStories,
  number,
  type Place,
  type Point,
  type Story,
} from "./place-stories";

export type Comparison = {
  id: string;
  story: Story;
  /** What the figure is a share of, where the title does not say. */
  note?: string;
  periods: { year: number; label: string; cells: Point[] }[];
};

function seriesFor(place: Place) {
  const items = new Map<string, Story>();
  census.forEach(([id], i) => {
    if (!Number.isFinite(place.values[i])) return;
    const key = ["literacy_female", "literacy_male"][i - 6] ?? id;
    items.set(key, censusStory(place, i));
  });
  for (const item of fiscalStories(place)) items.set(item.id, item);
  return items;
}

// A comparison uses the latest period shared by every selected place.
// Never fill an absent observation with a zero or another place's total.
export function comparisons(places: Place[]): Comparison[] {
  if (places.length < 2) return [];
  const series = places.map(seriesFor);
  const mixed = places.some((p) => p.level === 3) && places.some((p) => p.level !== 3);
  const results: Comparison[] = [];
  for (const [id, story] of series[0]) {
    if (mixed && id === "population") continue;
    const periods = story.points.flatMap((point) => {
      const cells = series.map((s) =>
        s.get(id)?.points.find((p) => p.year === point.year),
      );
      if (!cells.every((p): p is Point => p !== undefined)) return [];
      return [{ year: point.year, label: point.label ?? String(point.year), cells }];
    });
    if (periods.length) results.push({ id, story, periods });
  }
  return results;
}

function signed(value: number) {
  if (value === 0) return "0";
  const sign = value > 0 ? "+" : "−";
  return sign + (Math.abs(value) < 0.05 ? "<0.1" : number.format(Math.abs(value)));
}

export function difference(
  value: number,
  reference: number,
  rate: boolean,
  money: boolean,
) {
  const delta = value - reference;
  const absolute = (money ? "NPR " : "") + signed(delta);
  if (!reference)
    return absolute + (rate ? " percentage points" : "") + " · % undefined";
  const relative = signed((100 * delta) / Math.abs(reference)) + "%";
  return absolute + (rate ? " percentage points" : "") + " (" + relative + ")";
}
