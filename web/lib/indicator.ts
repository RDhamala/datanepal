/**
 * What the indicator and topic templates need beyond lib/data.
 *
 * Every indicator page asks the same national questions -- the headline for
 * each related indicator, the sources behind this one -- so the national
 * context is assembled once per build and shared by all 36 pages and the ten
 * topic hubs, rather than each rebuilding the profile of Nepal.
 */

import {
  country,
  distributionsFor,
  nationalHeadline,
  observations,
  placeProfile,
  places,
  populationOf,
  seriesFor,
  sourcesFor,
  tablesFor,
  units,
  type Place,
} from "./data";
import { hrefOf } from "./editorial";
import { LOCAL_TYPES, peersOf } from "./place";

let ctx: ReturnType<typeof build> | null = null;

async function build() {
  const np = await country();
  const [pop, series, profile, us, distributions] = await Promise.all([
    np ? populationOf(np) : null,
    np ? seriesFor(np) : [],
    np ? placeProfile(np) : [],
    units(),
    np ? distributionsFor(np.place_id) : [],
  ]);
  return { np, pop, series, profile, units: us, distributions };
}

/** Nepal's population, series, profile and distributions, built once. */
export function nationalContext() {
  return (ctx ??= build());
}

/** The current national figure for an indicator, however it is stored. */
export async function headlineOf(indicatorId: string) {
  return nationalHeadline(indicatorId, await nationalContext());
}

/**
 * The sources behind one indicator, not every source behind the
 * observations table. The footer of a page about inflation should name the
 * World Bank, not the Election Commission.
 */
export async function sourcesOfIndicator(indicatorIds: string[]) {
  const ids = new Set(indicatorIds);
  const obs = await observations();
  const datasets = new Set(
    obs.filter((o) => ids.has(o.indicator_id)).map((o) => o.dataset_id),
  );
  const tables = tablesFor(["observations", "indicators", "units"]);
  return {
    tables,
    sources: sourcesFor(tables).filter((s) => datasets.has(s.dataset_id)),
  };
}

export type LocalGroup = {
  province: Place;
  href: string;
  points: { id: string; name: string; value: number }[];
};

/**
 * Every local government's value, grouped by province, for one indicator.
 * Falls back to districts when the indicator stops at district level. Empty
 * when it is not published below the province.
 */
export async function localGroupsOf(indicatorId: string): Promise<{
  level: "local" | "district" | null;
  groups: LocalGroup[];
}> {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const provinceOf = (p: Place): Place | undefined => {
    let cur: Place | undefined = p;
    while (cur && cur.place_type !== "province") {
      cur = cur.parent_place_id ? byId.get(cur.parent_place_id) : undefined;
    }
    return cur;
  };

  for (const level of ["local", "district"] as const) {
    const values = await peersOf(
      indicatorId,
      level === "local" ? LOCAL_TYPES[0] : level,
    );
    if (!values.size) continue;
    const groups = new Map<string, LocalGroup>();
    for (const [id, value] of values) {
      const p = byId.get(id);
      const prov = p && provinceOf(p);
      if (!p || !prov) continue;
      const g = groups.get(prov.place_id) ?? {
        province: prov,
        href: hrefOf(prov, byId),
        points: [],
      };
      g.points.push({ id, name: p.name_en, value });
      groups.set(prov.place_id, g);
    }
    return { level, groups: [...groups.values()] };
  }
  return { level: null, groups: [] };
}
