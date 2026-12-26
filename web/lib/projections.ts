/**
 * The National Statistics Office's population projections.
 *
 * Kept apart from `population`, which is the census count: the office starts
 * from an adjusted 2021 population, so a projection less the count is not all
 * growth. Every change here is between two projections.
 */

import { table, type Observation } from "./data";

export type Scenario = "low" | "medium" | "high";
export type Projection = {
  year: number;
  people: number;
  /** Medium scenario, summing to `people` within the office's rounding. */
  under15: number;
  working: number;
  older: number;
};
/** People by year in the medium scenario, for any place that has them. */
export type Outlook<
  Y extends { year: number; people: number } = { year: number; people: number },
> = {
  /** Every fifth year from 2026. */
  years: Y[];
  first: Y;
  last: Y;
  /** Percent change in people from `first` to `last`. */
  change: number;
  /** Nepal only: people in the last year in each scenario. */
  scenarios: Record<Scenario, number> | null;
};
export type Projections = Outlook<Projection>;

export const PROJECTION_YEARS = [2026, 2031, 2036, 2041, 2046, 2051];

const groupOf = (band: string): "under15" | "working" | "older" => {
  const from = Number.parseInt(band, 10);
  if (!Number.isFinite(from)) throw new Error(`Unknown age band ${band}`);
  return from < 15 ? "under15" : from < 65 ? "working" : "older";
};

let index: Promise<Map<string, Projections>> | undefined;
const projectionIndex = () =>
  (index ??= table<Observation>("observations.parquet").then((rows) => {
    const wanted = new Set(PROJECTION_YEARS);
    // place -> "year|dimension key" -> people
    const cells = new Map<string, Map<string, number>>();
    for (const o of rows) {
      if (o.indicator_id !== "projected_population" || !o.place_id) continue;
      const year = Number(o.period_start.slice(0, 4));
      if (!wanted.has(year)) continue;
      if (o.value_numeric == null)
        throw new Error(`Empty projection: ${o.observation_id}`);
      const own = cells.get(o.place_id) ?? new Map<string, number>();
      own.set(`${year}|${o.dimension_key}`, o.value_numeric);
      cells.set(o.place_id, own);
    }

    const out = new Map<string, Projections>();
    for (const [place, own] of cells) {
      const years = PROJECTION_YEARS.map((year): Projection => {
        const people = own.get(
          `${year}|age_band=all|projection_scenario=medium|sex=all`,
        );
        if (people === undefined) throw new Error(`No ${year} projection for ${place}`);
        const ages = { under15: 0, working: 0, older: 0 };
        for (const [key, value] of own) {
          const band = key.match(
            /^(\d+)\|age_band=(\d[^|]*)\|projection_scenario=medium\|sex=all$/,
          );
          if (band && Number(band[1]) === year) ages[groupOf(band[2])] += value;
        }
        return { year, people, ...ages };
      });
      const [first, last] = [years[0], years.at(-1)!];
      const by = (s: Scenario) =>
        own.get(`${last.year}|age_band=all|projection_scenario=${s}|sex=all`);
      const [low, medium, high] = [by("low"), by("medium"), by("high")];
      out.set(place, {
        years,
        first,
        last,
        change: 100 * (last.people / first.people - 1),
        scenarios:
          low !== undefined && medium !== undefined && high !== undefined
            ? { low, medium, high }
            : null,
      });
    }
    return out;
  }));

export async function projectionsFor(placeId: string): Promise<Projections | null> {
  return (await projectionIndex()).get(placeId) ?? null;
}

/** Classes for a map of change, each up to but not including its limit. */
export const CHANGE_CLASSES = [
  { below: -20, label: "Falls over 20%" },
  { below: -5, label: "Falls 5–20%" },
  { below: 5, label: "Within 5%" },
  { below: 20, label: "Grows 5–20%" },
  { below: Infinity, label: "Grows over 20%" },
];
export const changeClass = (change: number) =>
  CHANGE_CLASSES.findIndex((c) => change < c.below);

/** "+12.4%", with a true minus sign. */
export const signed = (change: number) => {
  const text = Math.abs(change).toFixed(1);
  return text === "0.0" ? "0.0%" : `${change > 0 ? "+" : "−"}${text}%`;
};
