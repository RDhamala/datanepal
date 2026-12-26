/**
 * What the place template needs beyond `editorialPlace`.
 *
 * editorialPlace answers "what is true of this place". The template also asks
 * "where does it sit among every place of its kind", which needs the value of
 * every peer, and "what does its parent look like on the map". Those are the
 * same answer for every page at a level, so they are computed once per level
 * and cached: 753 local-government pages share one table of 753 values rather
 * than each rebuilding it.
 */

import { boundaries, comparisonFor, placeProfile, places, type Place } from "./data";
import { parseGeometry, projector, toPath } from "./geo";

export const LOCAL_TYPES = [
  "metropolitan",
  "sub_metropolitan",
  "municipality",
  "rural_municipality",
];

/** Every place type a place is compared against: all four local types count as one level. */
export const peerTypes = (placeType: string) =>
  LOCAL_TYPES.includes(placeType) ? LOCAL_TYPES : [placeType];

export const PEER_NOUN: Record<string, string> = {
  province: "provinces",
  district: "districts",
  local: "local governments",
};
export const peerNoun = (placeType: string) =>
  PEER_NOUN[LOCAL_TYPES.includes(placeType) ? "local" : placeType] ?? "places";

const peerCache = new Map<string, Promise<Map<string, number>>>();

/**
 * One value per place at a level, census before projection.
 *
 * comparisonFor already picks the enumeration over the projection and keeps
 * every place on the same reference period, which is what makes the ranks
 * comparable.
 */
export function peersOf(indicatorId: string, placeType: string) {
  const types = peerTypes(placeType);
  const key = `${indicatorId}:${types.join(",")}`;
  let hit = peerCache.get(key);
  if (!hit) {
    hit = Promise.all(types.map((t) => comparisonFor(indicatorId, t))).then(
      (parts) =>
        new Map(parts.flatMap((p) => p.rows).map((r) => [r.place.place_id, r.value])),
    );
    peerCache.set(key, hit);
  }
  return hit;
}

/** People per household for every peer, where both counts exist. */
export async function householdSizeOf(placeType: string) {
  const [pop, hh] = await Promise.all([
    peersOf("population", placeType),
    peersOf("households", placeType),
  ]);
  const out = new Map<string, number>();
  for (const [id, p] of pop) {
    const h = hh.get(id);
    if (h) out.set(id, p / h);
  }
  return out;
}

const sexCache = new Map<string, Promise<{ women?: number; men?: number }>>();

/** Literacy of women and men for one place. Cached: ancestors repeat across pages. */
export function literacyBySex(place: Place) {
  let hit = sexCache.get(place.place_id);
  if (!hit) {
    hit = placeProfile(place).then((profile) => {
      const m = profile
        .flatMap((t) => t.metrics)
        .find((x) => x.indicatorId === "literacy_rate");
      return {
        women: m?.bySex.find((b) => b.sex === "female")?.value,
        men: m?.bySex.find((b) => b.sex === "male")?.value,
      };
    });
    sexCache.set(place.place_id, hit);
  }
  return hit;
}

/** Rank (1 = highest) of one place among a set of ids, by a value table. */
export function rankAmong(values: Map<string, number>, ids: string[], placeId: string) {
  const value = values.get(placeId);
  if (value === undefined || !ids.includes(placeId)) return null;
  const valid = ids.filter((id) => values.has(id));
  return {
    rank: 1 + valid.filter((id) => values.get(id)! > value).length,
    of: valid.length,
  };
}

export type Locator = {
  width: number;
  height: number;
  label: string;
  shapes: { id: string; d: string; current: boolean }[];
};

/**
 * The parent's map with this place filled. Nepal has no parent and no locator.
 */
export async function locatorFor(
  place: Place,
  frame = { maxWidth: 220, maxHeight: 180 },
): Promise<Locator | null> {
  if (!place.parent_place_id) return null;
  const [geo, all] = await Promise.all([boundaries(), places()]);
  const parent = all.find((p) => p.place_id === place.parent_place_id);
  const shapes = geo.filter(
    (g) =>
      g.parent_place_id === place.parent_place_id && g.place_type !== "protected_area",
  );
  if (!shapes.length) return null;
  const rings = shapes.map((s) => parseGeometry(s.geometry_geojson));
  const proj = projector(rings, frame);
  const where =
    parent?.place_type === "country" ? "Nepal" : `${parent?.name_en ?? "its parent"}`;
  return {
    width: proj.width,
    height: proj.height,
    label: `Map of ${where} with ${place.name_en} highlighted`,
    shapes: shapes.map((s, i) => ({
      id: s.place_id,
      d: toPath(rings[i], proj.project),
      current: s.place_id === place.place_id,
    })),
  };
}
