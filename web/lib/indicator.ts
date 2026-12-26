/**
 * What the indicator and topic templates need beyond lib/data.
 *
 * Every indicator page asks the same national questions -- the headline for
 * each related indicator, the sources behind this one -- so the national
 * context is assembled once per build and shared by all 36 pages and the ten
 * topic hubs, rather than each rebuilding the profile of Nepal.
 */

import { PROVINCE_SPENDING, provinceSpendingFor } from "@/lib/province-spending";
import {
  budgetFor,
  country,
  disastersFor,
  datasetsOf,
  distributionsFor,
  fiscalSeriesFor,
  fiscalSeriesIndicators,
  gdpFor,
  nationalHeadline,
  placeProfile,
  places,
  populationOf,
  povertyFor,
  healthFor,
  rainfallFor,
  seriesFor,
  sourcesFor,
  tablesFor,
  units,
  type FiscalSeries,
  type Place,
} from "./data";
import { hrefOf } from "./editorial";
import { farmsFor } from "./farms";
import { schoolsFor } from "./schools";
import { LOCAL_TYPES, peersOf } from "./place";

let ctx: ReturnType<typeof build> | null = null;

async function build() {
  const np = await country();
  const [
    pop,
    series,
    profile,
    us,
    distributions,
    budget,
    gdp,
    poverty,
    health,
    disasters,
    rainfall,
    schools,
    farms,
  ] = await Promise.all([
    np ? populationOf(np) : null,
    np ? seriesFor(np) : [],
    np ? placeProfile(np) : [],
    units(),
    np ? distributionsFor(np.place_id) : [],
    np ? budgetFor(np.place_id) : null,
    np ? gdpFor(np.place_id) : null,
    np ? povertyFor(np.place_id) : null,
    np ? healthFor(np.place_id) : null,
    np ? disastersFor(np.place_id) : null,
    np ? rainfallFor(np.place_id) : null,
    np ? schoolsFor(np.place_id) : null,
    np ? farmsFor(np.place_id) : null,
  ]);
  const fiscal = new Map<string, FiscalSeries>();
  for (const id of await fiscalSeriesIndicators()) {
    const s = await fiscalSeriesFor(id);
    if (s) fiscal.set(id, s);
  }
  // Province spending is published below Nepal, so it is no national
  // fiscal series; its headline is the seven provinces' total.
  const provinces = np ? await provinceSpendingFor(np.place_id) : null;
  if (provinces) {
    const years = provinces.years.map((y) => ({
      label: y.label,
      periodStart: y.periodStart,
      value: y.total,
      status: "actual",
      datasetId: "fcgo-province-expenditure",
    }));
    fiscal.set(PROVINCE_SPENDING, {
      indicatorId: PROVINCE_SPENDING,
      unitId: "npr_current",
      years,
      latest: years.at(-1)!,
      parts: [],
    });
  }
  return {
    np,
    pop,
    series,
    profile,
    units: us,
    distributions,
    budget,
    gdp,
    poverty,
    health,
    disasters,
    rainfall,
    schools,
    farms,
    fiscal,
  };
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
 *
 * Only observations is narrowed. Geography stays whole because every one of
 * these pages names or maps places, and citing the population publisher but
 * not the boundary publisher would be an attribution gap. `extra` adds tables
 * a page reads beyond those, such as place_boundaries for a drawn map.
 */
export async function sourcesOfIndicator(indicatorIds: string[], extra: string[] = []) {
  return {
    sources: sourcesFor(
      tablesFor(["observations", "geography", "indicators", "units", ...extra]),
      await datasetsOf(indicatorIds),
    ),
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
