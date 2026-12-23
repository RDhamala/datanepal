/**
 * The Statistics Office's projections for local governments, to 2036.
 *
 * Kept apart from lib/projections.ts because they count something else: people
 * in households, without the institutions a district's projection includes. A
 * district's local governments therefore never sum to it.
 */

import { table, type Observation } from "./data";
import type { Outlook } from "./projections";

export const LOCAL_PROJECTION_YEARS = [2026, 2031, 2036];

let index: Promise<Map<string, Outlook>> | undefined;
const outlooks = () =>
  (index ??= table<Observation>("observations.parquet").then((rows) => {
    const cells = new Map<string, Map<number, number>>();
    for (const o of rows) {
      if (o.indicator_id !== "projected_household_population" || !o.place_id) continue;
      if (o.value_numeric == null)
        throw new Error(`Empty projection: ${o.observation_id}`);
      const own = cells.get(o.place_id) ?? new Map<number, number>();
      own.set(Number(o.period_start.slice(0, 4)), o.value_numeric);
      cells.set(o.place_id, own);
    }
    return new Map(
      [...cells].map(([place, own]) => {
        const years = LOCAL_PROJECTION_YEARS.map((year) => {
          const people = own.get(year);
          if (people === undefined)
            throw new Error(`No ${year} projection for ${place}`);
          return { year, people };
        });
        const [first, last] = [years[0], years.at(-1)!];
        const change = 100 * (last.people / first.people - 1);
        return [place, { years, first, last, change, scenarios: null }];
      }),
    );
  }));

export async function localOutlookFor(placeId: string): Promise<Outlook | null> {
  return (await outlooks()).get(placeId) ?? null;
}
