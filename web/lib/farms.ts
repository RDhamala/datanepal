/**
 * Farm holdings, land and parcels, from NSO's National Sample Census of
 * Agriculture 2021/22.
 *
 * Held from the generic accessors (site.json sets ownView): every figure is a
 * sample estimate from 2022, which a generic chart or the compare tool would
 * set beside the 2021 population census as if both were one count. Local
 * governments have farm land only, with NSO's own 95% limits; Nepal,
 * provinces and districts have holdings, parcels and land split into wet and
 * dry, without limits.
 */

import { formatPeriod } from "./format";
import { table, type Estimate, type Observation } from "./data";

export const FARM_DATASET = "nso-nsca-2021-22";

export type Farms = {
  /** "2022": fieldwork ran 19 April to 2 June 2022. */
  label: string;
  /** Hectares. low and high are NSO's 95% limits, or the value itself where
   *  NSO publishes none (Nepal, provinces, districts). */
  land: Estimate;
  /** True where NSO publishes the land figure's margin of error. */
  ranged: boolean;
  /** NSO's relative standard error of land, as printed (0.081 is 8.1%). */
  rse: number | null;
  wet: number | null;
  dry: number | null;
  holdings: number | null;
  parcels: number | null;
};

let index: Promise<Map<string, Farms>> | undefined;

const farmIndex = () =>
  (index ??= Promise.all([
    table<Observation>("observations.parquet"),
    table<{
      observation_id: string;
      lower_95: number;
      upper_95: number;
      relative_standard_error: number | null;
    }>("observation_intervals.parquet"),
  ]).then(([rows, intervals]) => {
    const range = new Map(intervals.map((i) => [i.observation_id, i]));
    const cells = new Map<string, Map<string, number>>();
    const ids = new Map<string, string>();
    let label = "";
    for (const o of rows) {
      if (o.dataset_id !== FARM_DATASET || !o.place_id) continue;
      if (o.value_numeric == null)
        throw new Error(`Empty farm figure: ${o.observation_id}`);
      label = formatPeriod(o);
      const own = cells.get(o.place_id) ?? new Map<string, number>();
      const key = `${o.indicator_id}|${o.dimension_key}`;
      own.set(key, o.value_numeric);
      cells.set(o.place_id, own);
      if (key === "agricultural_holding_area|land_type=all")
        ids.set(o.place_id, o.observation_id);
    }
    const out = new Map<string, Farms>();
    for (const [place, c] of cells) {
      const land = c.get("agricultural_holding_area|land_type=all");
      if (land == null) continue;
      const i = range.get(ids.get(place)!);
      out.set(place, {
        label,
        land: { value: land, low: i?.lower_95 ?? land, high: i?.upper_95 ?? land },
        ranged: i != null,
        rse: i?.relative_standard_error ?? null,
        wet: c.get("agricultural_holding_area|land_type=wet") ?? null,
        dry: c.get("agricultural_holding_area|land_type=dry") ?? null,
        holdings: c.get("agricultural_holdings|none") ?? null,
        parcels: c.get("agricultural_parcels|none") ?? null,
      });
    }
    return out;
  }));

export async function farmsFor(placeId: string): Promise<Farms | null> {
  return (await farmIndex()).get(placeId) ?? null;
}
