/**
 * Tests for the build-time data layer.
 *
 * These read the real published Parquet rather than fixtures, deliberately, and
 * assert against externally known facts about Nepal -- 7 provinces, 77
 * districts, 753 local units, 17 age bands. A fixture would agree with whatever
 * the code produced while being wrong, which is exactly the failure mode that
 * once let 262,948 people over 80 vanish from the dataset while every
 * consistency check passed.
 */

import fs from "node:fs";
import path from "node:path";
import { againstNepal } from "@/lib/estimate";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { describe, expect, it } from "vitest";
import { exactValue } from "./findings";
import { againstAverage } from "./rainfall";
import { headlineOf } from "./indicator";
import { fiscalYearLabel, formatDensity, formatPeriod } from "./format";
import {
  HELD_DATASETS,
  HELD_INDICATORS,
  HELD_PERIOD_TYPES,
  HEALTH_INDICATOR,
  healthFor,
  OWN_VIEW_INDICATORS,
  BUDGET_INDICATOR,
  SPENDING_INDICATOR,
  GDP_INDICATOR,
  POVERTY_INDICATOR,
  FOOD_PRICE_INDICATOR,
  povertyFor,
  disastersFor,
  OWN_VIEW_DATASETS,
  DISASTER_INDICATOR,
  RAINFALL_INDICATOR,
  rainfallFor,
  gdpFor,
  fiscalSeriesFor,
  fiscalSeriesIndicators,
  producerOf,
  nationalFiscalSeries,
  tradeSplitFor,
  AGE_BANDS,
  allPlaces,
  asPercentValue,
  country,
  dimensionKey,
  formatCompact,
  formatNumber,
  formatPercent,
  formatWithUnit,
  indicators,
  localUnitsOf,
  manifest,
  observations,
  placeBySlug,
  metricMapFor,
  places,
  provinces,
  populationOf,
  seriesFor,
  datasetsOf,
  licences,
  sourcesFor,
  statusLabel,
  tablesFor,
  nationalHeadline,
  units,
  topics,
  liveTopics,
  indicatorSlug,
  indicatorBySlug,
  comparisonFor,
  budgetFor,
  householdPopulation,
  GRANT_TYPES,
  constituencyResults,
  partyNationalResults,
  partyResultsFor,
} from "./data";
import { requiredCredit } from "./licence";

const LOCAL_TYPES = new Set([
  "metropolitan",
  "sub_metropolitan",
  "municipality",
  "rural_municipality",
]);

describe("places", () => {
  it("has the right count of each place type", async () => {
    const all = await places();
    const of = (t: string) => all.filter((p) => p.place_type === t).length;

    expect(of("country")).toBe(1);
    expect(of("province")).toBe(7);
    expect(of("district")).toBe(77);
    expect(all.filter((p) => LOCAL_TYPES.has(p.place_type))).toHaveLength(753);
    expect(of("protected_area")).toBe(22);
  });

  it("gives every place a unique surrogate id", async () => {
    const all = await places();
    expect(new Set(all.map((p) => p.place_id)).size).toBe(all.length);
  });

  it("excludes places that no longer exist", async () => {
    // places() filters; allPlaces() does not. Every page in the site is
    // generated from the former, so a historical district leaking through
    // would statically render a page for a place abolished in 2015 -- which
    // fails as a 404 that should not exist, not as a build error.
    const current = await places();
    expect(current.every((p) => p.is_current)).toBe(true);
    expect(current.every((p) => p.valid_to === null)).toBe(true);
  });

  it("keeps historical places available, and out of the default view", async () => {
    const [current, everything] = await Promise.all([places(), allPlaces()]);
    const historical = everything.filter((p) => !p.is_current);

    // The seeded pre-2015 districts. If this drops to zero the temporal model
    // has silently stopped loading, and the succession tests below would then
    // be asserting over an empty set.
    expect(historical.length).toBeGreaterThan(0);
    expect(historical.map((p) => p.name_en).sort()).toContain("Nawalparasi");

    // Wards are published in the same table and held out of places() until a
    // page shows them. Counted, so a ward reaching the 838 profiles, or one
    // going missing, fails here.
    const wards = everything.filter((p) => p.place_type === "ward");
    expect(wards.length).toBe(6743);
    expect(current.some((p) => p.place_type === "ward")).toBe(false);

    // So are the 25 market towns; lib/food-prices.ts reads them.
    const markets = everything.filter((p) => p.place_type === "market");
    expect(markets.length).toBe(25);

    expect(everything.length).toBe(
      current.length + historical.length + wards.length + markets.length,
    );
    // A historical place must be closed and must not be reachable as current.
    expect(historical.every((p) => p.valid_to !== null)).toBe(true);
    const currentIds = new Set(current.map((p) => p.place_id));
    expect(historical.some((p) => currentIds.has(p.place_id))).toBe(false);
  });

  it("uses a surrogate id, not the source P-code", async () => {
    // The distinction matters: a paid API contract must survive OCHA
    // renumbering a P-code. If place_id ever equals ocha_pcode, the surrogate
    // has collapsed back into a source identifier.
    const all = await places();
    expect(all.every((p) => p.place_id !== p.ocha_pcode)).toBe(true);
    expect(all.every((p) => p.place_id.startsWith("pl_"))).toBe(true);
  });

  it("links every place except the country to a parent that exists", async () => {
    const all = await places();
    const ids = new Set(all.map((p) => p.place_id));
    const orphans = all.filter(
      (p) =>
        p.place_type !== "country" &&
        (!p.parent_place_id || !ids.has(p.parent_place_id)),
    );
    expect(orphans.map((o) => o.name_en)).toEqual([]);
  });

  it("keeps administrative slugs unique within a parent, which the URL scheme relies on", async () => {
    // Scoped to the administrative hierarchy, because that is what the URL
    // scheme covers. Protected areas are federally administered and sit outside
    // it -- and four of them (Shivapuri, Dhorpatan, Shuklaphanta, Lumbini
    // Sanskritik) share both a name and a parent district with a local unit.
    // They therefore need their own URL namespace, not a slot in
    // /np/<province>/<district>/.
    const ADMIN = new Set(["country", "province", "district", ...LOCAL_TYPES]);
    const all = (await places()).filter((p) => ADMIN.has(p.place_type));
    const seen = new Set<string>();
    const collisions: string[] = [];
    for (const p of all) {
      const key = `${p.parent_place_id ?? "root"}/${p.slug}`;
      if (seen.has(key)) collisions.push(key);
      seen.add(key);
    }
    expect(collisions).toEqual([]);
  });

  it("has protected areas that would collide with local units if they shared a namespace", async () => {
    // Asserting the hazard rather than assuming it away: if a future URL change
    // puts protected areas under the administrative path, this documents why
    // that breaks.
    const all = await places();
    const admin = new Map(
      all
        .filter((p) => LOCAL_TYPES.has(p.place_type))
        .map((p) => [`${p.parent_place_id}/${p.slug}`, p.name_en]),
    );
    const clashing = all
      .filter(
        (p) =>
          p.place_type === "protected_area" &&
          admin.has(`${p.parent_place_id}/${p.slug}`),
      )
      .map((p) => p.name_en);
    expect(clashing.length).toBeGreaterThan(0);
  });

  it("still has local unit names shared across districts", async () => {
    // If this ever reaches zero, flat URLs would become safe. Assert it rather
    // than assume it -- and it is also why the name crosswalk requires
    // uniqueness on both sides before matching.
    const units = (await places()).filter((p) => LOCAL_TYPES.has(p.place_type));
    const counts = new Map<string, number>();
    for (const u of units) counts.set(u.name_en, (counts.get(u.name_en) ?? 0) + 1);
    expect([...counts.values()].filter((n) => n > 1).length).toBeGreaterThan(0);
  });

  it("resolves places by slug within their parent", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    expect(bagmati).toBeDefined();
    const ktm = await placeBySlug("district", "kathmandu", bagmati!.place_id);
    expect(ktm?.name_en).toBe("Kathmandu");
    expect(ktm?.ocha_pcode).toBe("NP0327");
  });

  it("puts 11 local units in Kathmandu district", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = await placeBySlug("district", "kathmandu", bagmati!.place_id);
    expect(await localUnitsOf(ktm!.place_id)).toHaveLength(11);
  });

  it("excludes protected areas from local units", async () => {
    const all = await places();
    const protectedAreas = all.filter((p) => p.place_type === "protected_area");
    for (const pa of protectedAreas.slice(0, 5)) {
      const siblings = await localUnitsOf(pa.parent_place_id!);
      expect(siblings.map((s) => s.place_id)).not.toContain(pa.place_id);
    }
  });
});

describe("observations — architectural invariants", () => {
  it("resolves every observation to a declared indicator", async () => {
    const [obs, inds] = await Promise.all([observations(), indicators()]);
    const known = new Set(inds.map((i) => i.indicator_id));
    const unknown = [...new Set(obs.map((o) => o.indicator_id))].filter(
      (i) => !known.has(i),
    );
    expect(unknown).toEqual([]);
  });

  it("resolves every observation to a declared unit", async () => {
    const [obs, us] = await Promise.all([observations(), units()]);
    const known = new Set(us.map((u) => u.unit_id));
    const unknown = [...new Set(obs.map((o) => o.unit_id))].filter(
      (u) => !known.has(u),
    );
    expect(unknown).toEqual([]);
  });

  it("resolves every observation to a documented source dataset", async () => {
    const obs = await observations();
    const known = new Set(manifest().sources.map((s) => s.dataset_id));
    const unknown = [...new Set(obs.map((o) => o.dataset_id))].filter(
      (d) => !known.has(d),
    );
    expect(unknown).toEqual([]);
  });

  it("gives every observation a value or a status explaining its absence", async () => {
    const obs = await observations();
    const unexplained = obs.filter(
      (o) =>
        o.value_numeric === null &&
        o.value_text === null &&
        !["suppressed", "not_collected"].includes(o.status),
    );
    expect(unexplained).toHaveLength(0);
  });

  it("has no duplicate observations on the natural key", async () => {
    const obs = await observations();
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const o of obs) {
      const key = [
        o.dataset_id,
        o.indicator_id,
        o.place_id ?? "~",
        o.period_start,
        o.period_end,
        o.dimension_key,
      ].join("|");
      if (seen.has(key)) dupes.push(key);
      seen.add(key);
    }
    expect(dupes).toEqual([]);
  });

  it("marks rates and per-capita indicators non-additive", async () => {
    const inds = await indicators();
    const rates = inds.filter((i) =>
      [
        "cpi_inflation_annual",
        "gdp_per_capita_usd",
        "remittances_percent_gdp",
      ].includes(i.indicator_id),
    );
    expect(rates.length).toBeGreaterThan(0);
    for (const r of rates) {
      expect(r.is_additive, `${r.indicator_id} must not be additive`).toBe(false);
    }
    expect(inds.find((i) => i.indicator_id === "population")!.is_additive).toBe(true);
  });
});

describe("observations — population", () => {
  it("reconciles province and district sums to the national total", async () => {
    const [obs, all] = await Promise.all([observations(), places()]);
    const level = new Map(all.map((p) => [p.place_id, p.place_type]));
    const totals = obs.filter(
      (o) =>
        o.indicator_id === "population" &&
        // The census, every resident: the institutional population is
        // carried at district level, so the levels above reconcile exactly.
        // This used to read the 2023 projection's key, which is now held
        // from pages (HELD_DATASETS), and so checked only the projection.
        o.dimension_key === "residence_type=all|sex=all",
    );
    expect(totals.length).toBe(1 + 7 + 77);
    const sumOf = (type: string) =>
      totals
        .filter((o) => level.get(o.place_id!) === type)
        .reduce((s, o) => s + (o.value_numeric ?? 0), 0);

    const national = totals.find(
      (o) => level.get(o.place_id!) === "country",
    )!.value_numeric!;
    expect(sumOf("province")).toBe(national);
    expect(sumOf("district")).toBe(national);
  });

  it("carries every age band including the open-ended top one", async () => {
    const obs = await observations();
    const bands = new Set(
      obs
        .filter((o) => o.indicator_id === "population")
        .map((o) => o.dimension_key.match(/age_band=([^|]+)/)?.[1])
        .filter(Boolean),
    );
    expect(bands.has("80+")).toBe(true);
    for (const b of AGE_BANDS) expect(bands.has(b)).toBe(true);
  });

  it("summarises a district correctly", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = await placeBySlug("district", "kathmandu", bagmati!.place_id);
    const pop = await populationOf(ktm!);

    expect(pop).not.toBeNull();
    expect(pop!.female + pop!.male).toBe(pop!.total);
    expect(pop!.density).toBeGreaterThan(0);
  });

  /*
    Kathmandu district has both a 2021 census count and a 2023 UNFPA projection.
    Which one leads is a substantive editorial decision, not an implementation
    detail: taking the latest period gave the district a modelled figure as its
    primary population while the actual enumeration sat unused, and then put
    2021 households beside 2023 population in one section, where dividing them
    gives 4.0 people per household instead of 3.75.
  */
  it("leads with the enumeration and shows no held projection beside it", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = await placeBySlug("district", "kathmandu", bagmati!.place_id);
    const pop = await populationOf(ktm!);

    expect(pop!.status).toBe("actual");
    expect(pop!.period).toBe(2021);
    expect(pop!.total).toBe(2_041_587);

    // UNFPA's 2023 projection sits 1.4-10.1% above every census count it
    // covers, an implausible ~3.7% a year (audit F1). It stays in
    // publish/dist and off the page.
    expect(pop!.laterEstimate).toBeNull();
    const shown = await observations();
    expect(shown.some((o) => HELD_DATASETS.has(o.dataset_id))).toBe(false);
  });

  it("uses the census age bands even where a newer projection exists", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = await placeBySlug("district", "kathmandu", bagmati!.place_id);
    const pop = await populationOf(ktm!);

    expect(pop!.bands).toHaveLength(AGE_BANDS.length);
    expect(pop!.bandPeriod).toBe(2021);
    expect(pop!.bandPeriod).toBe(pop!.period);
    expect(pop!.workingAgeShare).toBeGreaterThan(0.5);
    expect(pop!.workingAgeShare).toBeLessThan(0.9);
  });

  it("has no later estimate for a local government, where only the census reaches", async () => {
    const all = await places();
    const local = all.filter((p) => LOCAL_TYPES.has(p.place_type))[0];
    const pop = await populationOf(local);
    expect(pop!.status).toBe("actual");
    expect(pop!.laterEstimate).toBeNull();
    expect(pop!.bands).toHaveLength(17);
  });

  /*
    This block previously asserted that local units had no population at all,
    which was true while the only source stopped at district. The NSO census
    closed that gap, so the test now guards the thing that replaced it -- and
    guards it by shape rather than by a hardcoded dimension key, because a
    literal key is exactly what made every census figure invisible at first.
  */
  it("reads census population for local units", async () => {
    const all = await places();
    const local = all.filter((p) => LOCAL_TYPES.has(p.place_type));
    expect(local.length).toBe(753);

    const summary = await populationOf(local[0]);
    expect(summary).not.toBeNull();
    expect(summary!.total).toBeGreaterThan(0);
    // An enumeration, not a projection. Presenting one as the other is the
    // error this platform most needs to avoid.
    expect(summary!.status).toBe("actual");
    expect(summary!.period).toBe(2021);
    expect(summary!.female + summary!.male).toBe(summary!.total);
    expect(summary!.bands).toHaveLength(17);
  });

  it("gives every local unit a population, not just most of them", async () => {
    // A partial load is the failure mode to fear: it raises no error and
    // produces no obviously wrong row count. 752 would look fine.
    const local = (await places()).filter((p) => LOCAL_TYPES.has(p.place_type));
    const withPopulation = await Promise.all(
      local.map(async (p) => ((await populationOf(p))?.total ?? 0) > 0),
    );
    expect(withPopulation.filter(Boolean).length).toBe(753);
  });

  it("keeps local units summing to the national census total", async () => {
    // Local units carry household population; institutional population is
    // reported per district and belongs to no local unit. The two together are
    // the census total, and that is the arithmetic the residence_type
    // dimension exists to make checkable.
    const local = (await places()).filter((p) => LOCAL_TYPES.has(p.place_type));
    const totals = await Promise.all(
      local.map(async (p) => (await populationOf(p))?.total ?? 0),
    );
    const householdPopulation = totals.reduce((a, b) => a + b, 0);
    expect(householdPopulation).toBe(28_925_480);
    expect(householdPopulation + 239_098).toBe(29_164_578);
  });
});

describe("observations — national time series", () => {
  // This block is the architecture test: a national annual series with no
  // geography below country, no dimensions, and currency units. The previous
  // schema could not express it without meaningless nulls.
  it("exposes World Bank indicators as scalar series on the country", async () => {
    const np = await country();
    const series = await seriesFor(np!);
    const ids = series.map((s) => s.indicator.indicator_id);

    expect(ids).toContain("cpi_inflation_annual");
    expect(ids).toContain("gdp_per_capita_usd");
    expect(ids).toContain("remittances_received_usd");
  });

  it("carries a multi-decade series with no dimensions", async () => {
    const np = await country();
    const series = await seriesFor(np!);
    const cpi = series.find(
      (s) => s.indicator.indicator_id === "cpi_inflation_annual",
    )!;

    expect(cpi.points.length).toBeGreaterThan(50);
    expect(cpi.points[0].year).toBeLessThan(1980);
    // Sorted ascending, so a chart can plot it directly.
    const years = cpi.points.map((p) => p.year);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
  });

  it("distinguishes units including currency", async () => {
    const np = await country();
    const series = await seriesFor(np!);
    const byId = new Map(series.map((s) => [s.indicator.indicator_id, s]));

    expect(byId.get("cpi_inflation_annual")!.unit!.unit_kind).toBe("ratio");
    const gdp = byId.get("gdp_per_capita_usd")!;
    expect(gdp.unit!.unit_kind).toBe("currency");
    expect(gdp.unit!.currency_code).toBe("USD");
    // Price basis is part of the unit, so current and constant prices can never
    // be silently compared.
    expect(gdp.unit!.price_basis).toBe("current");
  });

  it("gives no series for a district, which has none", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = await placeBySlug("district", "kathmandu", bagmati!.place_id);
    expect(await seriesFor(ktm!)).toEqual([]);
  });
});

describe("manifest — provenance and licensing", () => {
  it("documents every source with publisher, licence, vintage and retrieval date", () => {
    const { sources } = manifest();
    expect(sources.length).toBeGreaterThanOrEqual(4);
    for (const s of sources) {
      expect(s.publisher, `${s.dataset_id} publisher`).toBeTruthy();
      expect(s.licence, `${s.dataset_id} licence`).toBeTruthy();
      expect(s.vintage, `${s.dataset_id} vintage`).toBeTruthy();
      expect(s.retrieved, `${s.dataset_id} retrieved`).toBeTruthy();
      expect(s.url, `${s.dataset_id} url`).toBeTruthy();
    }
  });

  it("computes each table's effective licence from its sources", () => {
    const obs = manifest().tables.find((t) => t.table === "observations")!;
    expect(obs.sources).toContain("cod-ps-npl");
    expect(obs.sources).toContain("worldbank-npl");
    expect(obs.sources).toContain("nso-nphc-2021");
    expect(obs.sources).toContain("ecn-hor-2026");
    /*
      The census changed this answer, which is the computation working rather
      than a regression. NSO states copyright and no open grant, so its terms
      are recorded as a deliberate project assertion and rank as the most
      conservative of the four -- and the whole observations table inherits it.
      That is the contamination rule doing its job: if a reader may only reuse
      the census with attribution to NSO, they may only reuse the table with it.
      Adding the election results (gov-open) does not change that -- gov-open
      is less restrictive than the NSO project decision, so it just joins the
      contributing list without moving the effective licence.
    */
    expect(obs.effective_licence).toBe("nso-official-statistics");
    expect(obs.contributing_licences).toEqual([
      "adb-kidb-terms",
      "cc-by-4.0",
      "cc-by-igo-3.0",
      "gov-open",
      "nso-official-statistics",
    ]);
  });

  it("publishes nothing under a share-alike licence", () => {
    // OpenStreetMap was rejected as a name source on exactly these grounds.
    // This is the guard that keeps that decision from being quietly undone.
    const shareAlike = manifest().tables.filter((t) => t.share_alike);
    expect(shareAlike.map((t) => t.table)).toEqual([]);
  });

  it("attributes the publisher, never the acquisition platform", () => {
    const obs = manifest().tables.find((t) => t.table === "observations")!;
    // Full institutional names, resolved through the source registry, because
    // that is what a citation needs.
    expect(obs.attribution).toContain("United Nations Population Fund");
    expect(obs.attribution).toContain("World Bank");
    // HDX is where the copy came from, not who produced it. Crediting the
    // platform would misattribute the work.
    expect(obs.attribution).not.toContain("Humanitarian Data Exchange");
  });

  it("records publisher and acquisition source separately", () => {
    const cod = manifest().sources.find((s) => s.dataset_id === "cod-ps-npl")!;
    expect(cod.publisher).toBe("United Nations Population Fund");
    expect(cod.acquired_from).toBe("Humanitarian Data Exchange");
    expect(cod.acquired_indirectly).toBe(true);
    expect(cod.acquisition_method).toBe("aggregator_download");

    // Where they coincide, the flag says so rather than pretending otherwise.
    const wb = manifest().sources.find((s) => s.dataset_id === "worldbank-npl")!;
    expect(wb.acquired_indirectly).toBe(false);
    expect(wb.acquisition_method).toBe("official_api");
  });

  it("assigns every source a provenance tier", () => {
    for (const s of manifest().sources) {
      expect(["A", "B", "C", "D"], `${s.dataset_id} tier`).toContain(s.source_tier);
    }
  });

  it("has reviewed reuse rights for every published source", () => {
    // "Publicly accessible" is not "commercially reusable". An unreviewed
    // source must not reach published tables.
    for (const s of manifest().sources) {
      expect(s.rights_review_status, `${s.dataset_id}`).not.toBe("not_reviewed");
      expect(s.commercial_reuse, `${s.dataset_id}`).not.toBe("unclear");
    }
  });

  it("publishes revision history", () => {
    const history = manifest().history;
    expect(history).not.toBeNull();
    expect(history!.row_count).toBeGreaterThan(4000);
  });

  it("resolves tables and their sources together", () => {
    const tables = tablesFor(["observations", "places"]);
    expect(tables).toHaveLength(2);
    const ids = sourcesFor(tables).map((s) => s.dataset_id);
    expect(ids).toContain("cod-ab-npl");
    expect(ids).toContain("worldbank-npl");
  });

  it("cites only the publishers behind a page's figures", async () => {
    const tables = tablesFor(["observations", "geography"]);
    const ids = sourcesFor(tables, await datasetsOf(["literacy_rate"])).map(
      (s) => s.dataset_id,
    );
    // Literacy is a census figure. UNFPA, ECN and the World Bank publish other
    // things in the same table and used to be credited here anyway.
    expect(ids.sort()).toEqual(["cod-ab-npl", "nso-nphc-2021", "wikidata-np-places"]);
  });

  it("knows which licence ids are real grants", async () => {
    const byId = new Map((await licences()).map((l) => [l.licence_id, l]));
    expect(byId.get("cc-by-4.0")?.spdx_id).toBe("CC-BY-4.0");
    expect(byId.get("gov-open")?.spdx_id).toBeNull();
    expect(byId.get("nso-official-statistics")?.spdx_id).toBeNull();
  });
});

describe("formatting", () => {
  it("formats numbers, percentages and compact values", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatNumber(null)).toBe("—");
    expect(formatPercent(0.4903)).toBe("49.0%");
    expect(formatCompact(20000)).toBe("20k");
    expect(formatCompact(2_000_000)).toBe("2M");
  });

  /*
    Every tier, because a missing one does not throw -- it silently prints an
    unreadable number. Remittances rendered as "US$11254.5M" before the billion
    tier existed, and nothing in the build noticed.
  */
  it("scales compact values through billions and trillions", () => {
    expect(formatCompact(30_899_443)).toBe("30.9M");
    expect(formatCompact(11_254_500_000)).toBe("11.3B");
    expect(formatCompact(45_000_000_000)).toBe("45B");
    expect(formatCompact(1_800_000_000_000)).toBe("1.8T");
    expect(formatCompact(-11_254_500_000)).toBe("-11.3B");
  });

  it("keeps the largest published figure inside four significant characters", async () => {
    // Guards the ceiling rather than one hard-coded value: whatever the biggest
    // number we publish happens to be, it must still render compactly.
    const obs = await observations();
    // A loop, not Math.max(...obs): spreading 140,000 arguments overflows the
    // call stack, which is how the census person tables first broke this.
    let max = 0;
    for (const o of obs) {
      const v = Math.abs(o.value_numeric ?? 0);
      if (Number.isFinite(v) && v > max) max = v;
    }
    expect(formatCompact(max).length).toBeLessThanOrEqual(6);
  });

  it("renders values with their unit", async () => {
    const us = await units();
    const percent = us.find((u) => u.unit_id === "percent")!;
    const usd = us.find((u) => u.unit_id === "usd_current")!;
    expect(formatWithUnit(7.1158, percent)).toBe("7.1%");
    expect(formatWithUnit(1447.6, usd)).toBe("US$1.4k");
    // A deficit is compacted like a surplus, its sign before the symbol.
    expect(formatWithUnit(-1_527_092_533_000, usd)).toBe("\u2212US$1.5T");
    expect(formatWithUnit(-12.5, usd)).toBe("\u2212US$12.50");
    const rs = { ...us.find((u) => u.unit_id === "npr_current")!, symbol: "Rs " };
    expect(exactValue(-1_527_092_533_000, rs)).toBe("\u2212Rs 1.5 trillion");
  });

  it("stays quiet for actual values and speaks up otherwise", () => {
    expect(statusLabel("actual")).toBeNull();
    expect(statusLabel("projection")).toBe("projection");
    expect(statusLabel("suppressed")).toBe("withheld");
  });

  it("converts shares for percent units without ambiguity", () => {
    // A female share of 0.495 once rendered as "0.5%" on a live topic page,
    // beside a correctly-multiplied "67.5%". Both looked plausible. The percent
    // unit takes 0-100; formatPercent takes 0-1. Route shares through
    // asPercentValue rather than remembering which is which.
    expect(asPercentValue(0.495)).toBeCloseTo(49.5);
    expect(asPercentValue(null)).toBe(0);
    expect(asPercentValue(undefined)).toBe(0);
    // formatPercent keeps the 0-1 convention.
    expect(formatPercent(0.495)).toBe("49.5%");
  });

  it("renders a plausible female share for Nepal", async () => {
    const np = await country();
    const pop = await populationOf(np!);
    const shown = asPercentValue(pop!.femaleShare);
    // Any national sex ratio lands between 45 and 55 percent. A value near 0.5
    // means the conversion was skipped.
    expect(shown).toBeGreaterThan(45);
    expect(shown).toBeLessThan(55);
  });

  it("builds canonical dimension keys with members sorted", () => {
    expect(dimensionKey({ sex: "female", age_band: "0-4" })).toBe(
      "age_band=0-4|sex=female",
    );
    expect(dimensionKey({})).toBe("none");
  });
});

describe("topics — the browse dimension", () => {
  it("gives every indicator a topic", async () => {
    const [inds, ts] = await Promise.all([indicators(), topics()]);
    const known = new Set(ts.map((t) => t.topic_id));
    const orphans = inds.filter((i) => !known.has(i.topic_id));
    expect(orphans.map((i) => i.indicator_id)).toEqual([]);
  });

  it("only marks a topic live when it actually holds observations", async () => {
    const live = await liveTopics();
    expect(live.length).toBeGreaterThan(0);
    for (const t of live) {
      expect(t.observation_count, `${t.topic_id}`).toBeGreaterThan(0);
      expect(t.indicator_count, `${t.topic_id}`).toBeGreaterThan(0);
    }
  });

  it("counts planned topics without pretending they have data", async () => {
    const all = await topics();
    // Tourism was the last planned topic, so none may be left; the twelve
    // are counted so the loop below cannot pass by reading no topics at all.
    expect(all.length).toBe(12);
    const planned = all.filter((t) => t.status === "planned");
    for (const t of planned) {
      expect(t.observation_count, `${t.topic_id}`).toBe(0);
    }
  });

  it("derives indicator slugs reversibly", async () => {
    for (const i of await indicators()) {
      const slug = indicatorSlug(i.indicator_id);
      expect(slug).not.toContain("_");
      const back = await indicatorBySlug(slug);
      expect(back?.indicator_id).toBe(i.indicator_id);
    }
  });
});

describe("geographic comparison", () => {
  it("ranks provinces by population and sums to the national total", async () => {
    const cmp = await comparisonFor("population", "province");
    expect(cmp.rows).toHaveLength(7);
    // Descending, so a ranked chart needs no further sorting.
    const values = cmp.rows.map((r) => r.value);
    expect([...values].sort((a, b) => b - a)).toEqual(values);

    const np = await country();
    const pop = await populationOf(np!);
    const summed = values.reduce((a, b) => a + b, 0);
    expect(summed).toBe(pop!.total);
  });

  it("returns nothing for an indicator with no subnational breakdown", async () => {
    // National inflation has no province values. Returning an empty result lets
    // the page omit the section rather than render an empty heading.
    const cmp = await comparisonFor("cpi_inflation_annual", "province");
    expect(cmp.rows).toEqual([]);
  });

  it("excludes dimension components so a comparison cannot double count", async () => {
    const cmp = await comparisonFor("population", "district");
    expect(cmp.rows).toHaveLength(77);
    const np = await country();
    const pop = await populationOf(np!);
    expect(cmp.rows.reduce((a, r) => a + r.value, 0)).toBe(pop!.total);
  });
});

describe("fiscal years and allocations (ADR-0011)", () => {
  it("names a fiscal year as government does, from its start date", () => {
    expect(fiscalYearLabel("2025-07-17")).toBe("2082/83");
    expect(fiscalYearLabel("2024-07-16")).toBe("2081/82");
    expect(fiscalYearLabel("2042-07-16")).toBe("2099/00");
    expect(
      formatPeriod({ period_start: "2025-07-17", period_type: "fiscal_year" }),
    ).toBe("FY 2082/83");
    expect(formatPeriod({ period_start: "2021-11-25", period_type: "instant" })).toBe(
      "2021",
    );
    expect(statusLabel("allocation")).toBe("allocation");
  });

  it("publishes the transfers but holds fiscal years off every generic accessor", async () => {
    const dist = path.join(__dirname, "..", "..", "publish", "dist");
    const raw = (await parquetReadObjects({
      file: await asyncBufferFromFile(path.join(dist, "observations.parquet")),
      columns: ["indicator_id", "dataset_id", "period_type", "status", "period_start"],
    })) as {
      dataset_id: string;
      indicator_id: string;
      period_type: string;
      status: string;
      period_start: string | Date;
    }[];
    const fiscal = raw.filter((o) => o.period_type === "fiscal_year");
    // Allocations: 838 places x 7 figures x 4 years. Releases (FCGO): 838
    // places x 1 total x 2 years (2080/81's ledger is a scanned image). Local governments' own expenditure (FCGO
    // schedule 4.1): 838 places x 3 years. NRB provincial GDP: 8 places (7
    // provinces and Nepal) x 8 years, of which the newest year's 8 are
    // provisional. NRB national CPI: Nepal x 3 groups x the 8 years the
    // fiscal-year seed can date. ADB's KIDB (NSO national accounts, NRB
    // current account): Nepal x 18 series x the 7 dateable years ADB reaches
    // (2075/76-2081/82). NRB's trade: 92 rows a year (exports and imports for
    // 4 partners x 11 goods rows, and 4 balances) x 8 years, less the 10 kinds
    // of goods missing for exports to China in 2075/76; the newest year is
    // provisional. NRB's monthly tables (nrb-cmefs): remittances, the current
    // account and the balance of payments in rupees, Nepal x 8 years, the
    // newest provisional. MoCTCA's tourism earnings, in rupees and in dollars,
    // for the 7 dateable years. FCGO's province spending (annex 2.7): 8 places
    // (7 provinces and Nepal) x 11 functions and total x 3 years, less the 8
    // defence rows 2079/80 does not print. In the export, each with its status.
    const provinces = 8 * 11 * 3 - 8;
    const trade = 92 * 8 - 10;
    const cmefs = 3 * 8;
    const tourism = 2 * 7;
    const count = (status: string) => fiscal.filter((o) => o.status === status).length;
    expect(count("allocation")).toBe(838 * 7 * 4);
    expect(count("actual")).toBe(
      838 * 2 +
        838 * 3 +
        56 +
        24 +
        18 * 7 +
        trade -
        92 +
        cmefs -
        3 +
        tourism +
        provinces,
    );
    expect(count("provisional")).toBe(8 + 92 + 3);
    expect(fiscal.length).toBe(
      838 * 7 * 4 +
        838 * 2 +
        838 * 3 +
        64 +
        24 +
        18 * 7 +
        trade +
        cmefs +
        tourism +
        provinces,
    );

    // NSO's poverty estimates: a rate for 838 places, and a count of people for
    // the 830 modelled ones. Held because no generic chart shows a range.
    const survey = raw.filter(
      (o) => o.dataset_id === "nso-poverty-2023" && o.period_type === "multi_year",
    );
    expect(survey.length).toBe(838 + 830);

    // The health facility register: 838 places x 7 types x 3 operators, a reading.
    const register = raw.filter((o) => o.dataset_id === "mohp-nhfr");
    const readings = new Set(register.map((o) => String(o.period_start))).size;
    expect(register.length).toBe(838 * 21 * readings);

    // Disaster records: every place's own counts, held because a yearly total
    // of reports would read as a trend (ADR-0018).
    const disasters = raw.filter((o) => o.dataset_id === "bipad-incidents");
    expect(disasters.length).toBe(30_084);
    // Market prices, which grow by about 600 a month. 43,633 on 23 December 2026.
    const monthly = raw.filter((o) => o.period_type === "month");
    expect(monthly.length).toBeGreaterThanOrEqual(43_633);

    const shown = await observations();
    expect(shown.some((o) => OWN_VIEW_DATASETS.has(o.dataset_id))).toBe(false);
    expect(shown.some((o) => HELD_PERIOD_TYPES.has(o.period_type))).toBe(false);
    // UNFPA's 2023 projection (4,590 rows, 85 places) is held too (F1).
    // So is rainfall, which rainfallFor() draws against its average.
    // The rest is everything not held for its period, its dataset or itself, so a
    // new dataset is counted by its own flags and not by a line here.
    expect(shown.length).toBe(
      raw.filter(
        (o) =>
          !HELD_PERIOD_TYPES.has(o.period_type) &&
          !OWN_VIEW_DATASETS.has(o.dataset_id) &&
          !HELD_INDICATORS.has(o.indicator_id) &&
          !HELD_DATASETS.has(o.dataset_id),
      ).length,
    );
    expect(raw.filter((o) => o.dataset_id === "cod-ps-npl").length).toBe(4590);
    // The budget indicator is held from the generic accessors, but it has a
    // renderer of its own, so it is listed and gets a page.
    const ids = new Set((await indicators()).map((i) => i.indicator_id));
    expect(ids.has(BUDGET_INDICATOR)).toBe(true);
    for (const id of [
      DISASTER_INDICATOR,
      BUDGET_INDICATOR,
      GDP_INDICATOR,
      HEALTH_INDICATOR,
      SPENDING_INDICATOR,
      POVERTY_INDICATOR,
      RAINFALL_INDICATOR,
      FOOD_PRICE_INDICATOR,
    ])
      expect(OWN_VIEW_INDICATORS.has(id), id).toBe(true);
    // The counts are drawn beside the rate and have no page of their own.
    expect(ids.has(POVERTY_INDICATOR)).toBe(true);
    expect(ids.has("people_in_poverty")).toBe(false);
    // Provincial GDP's every observation is a fiscal year, but it has a
    // renderer of its own (gdpFor, on its indicator page and the Economy
    // hub), so it is listed and gets a page.
    expect(ids.has(GDP_INDICATOR)).toBe(true);
    // Fiscal-year CPI inflation and the ADB national accounts and external
    // series are national fiscal-year series, drawn by fiscalSeriesFor on
    // their own pages, so they are listed too -- while their observations
    // stay off every generic accessor (asserted above).
    expect(ids.has("cpi_inflation_fiscal_year")).toBe(true);
    expect(ids.has("gdp_growth_real")).toBe(true);
    expect(ids.has("current_account_balance_usd")).toBe(true);
    expect(ids.has(SPENDING_INDICATOR)).toBe(true);
    expect(await datasetsOf([SPENDING_INDICATOR])).toEqual([
      "fcgo-consolidated-financial-statements",
    ]);
    // Cached as one array, so the observation indexes are built once.
    expect(await observations()).toBe(shown);
    // The Government card counts the budget, which its pages now show, and
    // province spending (8 places x 11 functions and total x 3 years, less
    // 2079/80's 8 missing defence rows).
    const government = (await topics()).find((t) => t.topic_id === "government")!;
    expect(government.indicator_count).toBe(7);
    expect(government.observation_count).toBe(
      140 + 838 * 7 * 4 + 838 * 2 + 838 * 3 + (8 * 11 * 3 - 8),
    );
    // And the pages that show it cite both publishers.
    expect((await datasetsOf([BUDGET_INDICATOR])).sort()).toEqual([
      "fcgo-consolidated-financial-statements",
      "mof-intergovernmental-transfers",
    ]);
  });

  it("uses the latest actual spending year even when newer grant allocations exist", async () => {
    const headline = await headlineOf(SPENDING_INDICATOR);
    expect(headline).toMatchObject({
      datasetId: "fcgo-consolidated-financial-statements",
      status: "Actual expenditure",
      period: "FY 2081/82",
    });
    expect(Math.round(headline!.value)).toBe(437_398_100_502);
  });

  it("budgetFor labels fiscal years and keeps allocation and release apart", async () => {
    const nepal = (await places()).find((p) => p.place_type === "country")!;
    const b = (await budgetFor(nepal.place_id))!;
    expect(b.years.map((y) => y.label)).toEqual([
      "FY 2079/80",
      "FY 2080/81",
      "FY 2081/82",
      "FY 2082/83",
    ]);
    const [y7980, y8081, y8182, y8283] = b.years;
    // The MoF books' grand totals: for 2079/80 and 2080/81, also the original
    // budget FCGO prints for those years.
    expect(y7980.allocated).toBe(300_371_600_000);
    expect(y8081.allocated).toBe(295_020_200_000);
    expect(y8182.allocated).toBe(312_426_100_000);
    expect(y8283.allocated).toBe(320_264_600_000);
    // FCGO's printed release totals. 2080/81's ledger is a scanned image.
    expect(y7980.released).toBeCloseTo(297_696_067_403.04, 0);
    expect(y8081.released).toBeNull();
    expect(y8182.released).toBeCloseTo(272_607_525_832.37, 0);
    expect(y8283.released).toBeNull();
    expect(b.releasedYear?.label).toBe("FY 2081/82");
    // FCGO schedule 4.1's total: what all 753 spent, from every source.
    expect(y8182.spent).toBeCloseTo(437_398_100_000, -6);
    expect(y8283.spent).toBeNull();
    expect(b.spentYear?.label).toBe("FY 2081/82");
    // Three years of spending, each now beside its allocation.
    expect(b.spending.map((y) => y.label)).toEqual([
      "FY 2079/80",
      "FY 2080/81",
      "FY 2081/82",
    ]);
    expect(b.spending[0].spent).toBeCloseTo(453_817_729_787.82, 0);
    expect(b.spending[1].spent).toBeCloseTo(423_790_272_385.53, 0);
    // Spending is not the grants: nationally it is far larger than the release.
    expect(y7980.spent).toBeCloseTo(453_817_729_787.82, 0);
    expect(y8182.spent!).toBeGreaterThan(y8182.released!);
    expect(y7980.spent!).toBeGreaterThan(y7980.released!);
    for (const y of b.years) {
      const grants = GRANT_TYPES.reduce((a, g) => a + y.byGrant[g], 0);
      expect(grants).toBe(y.allocated);
      expect(y.current + y.capital).toBe(y.allocated);
    }
  });

  it("budgetFor covers every local government, and nothing above them double-counts", async () => {
    const all = await places();
    const locals = all.filter((p) =>
      [
        "metropolitan",
        "sub_metropolitan",
        "municipality",
        "rural_municipality",
      ].includes(p.place_type),
    );
    const budgets = await Promise.all(locals.map((p) => budgetFor(p.place_id)));
    expect(budgets.filter((b) => b?.releasedYear).length).toBe(753);
    expect(budgets.filter((b) => b?.spentYear).length).toBe(753);
    const sumOf = (label: string) =>
      budgets.reduce(
        (a, b) => a + (b?.years.find((y) => y.label === label)?.allocated ?? 0),
        0,
      );
    expect(sumOf("FY 2082/83")).toBe(320_264_600_000);
    expect(sumOf("FY 2079/80")).toBe(300_371_600_000);
    // Both readable ledgers reach every local government.
    for (const label of ["FY 2079/80", "FY 2081/82"])
      expect(
        budgets.filter((b) => b?.years.find((y) => y.label === label)?.released != null)
          .length,
      ).toBe(753);
  });

  it("gdpFor labels fiscal years, carries status, and sums provinces to Nepal", async () => {
    const all = await places();
    const nepal = all.find((p) => p.place_type === "country")!;
    const national = (await gdpFor(nepal.place_id))!;
    expect(national.years.map((y) => y.label)).toEqual([
      "FY 2075/76",
      "FY 2076/77",
      "FY 2077/78",
      "FY 2078/79",
      "FY 2079/80",
      "FY 2080/81",
      "FY 2081/82",
      "FY 2082/83",
    ]);
    // NRB's provisional estimate for the newest year. The workbook prints
    // 6,600,098.097 million but stores more decimals, so the assertion
    // allows the sub-thousand tail.
    expect(national.latest.value).toBeCloseTo(6_600_098_097_000, -3);
    expect(national.latest.status).toBe("provisional");
    expect(national.years.slice(0, -1).every((y) => y.status === "actual")).toBe(true);

    const provinces = all.filter((p) => p.place_type === "province");
    const series = await Promise.all(provinces.map((p) => gdpFor(p.place_id)));
    expect(series.every((s) => s?.years.length === 8)).toBe(true);
    for (const [i, year] of national.years.entries()) {
      const sum = series.reduce((a, s) => a + s!.years[i].value, 0);
      // The connector asserts this identity at ingestion, to the same
      // tolerance (the source rounds to thousandths of a million); asserting
      // it here too means a broken export cannot pass unnoticed.
      expect(Math.abs(sum - year.value)).toBeLessThanOrEqual(
        Math.max(1_000_000, year.value * 1e-6),
      );
    }

    // Below province level there is no figure, and the accessor says so.
    const district = all.find((p) => p.place_type === "district")!;
    expect(await gdpFor(district.place_id)).toBeNull();
  });

  it("householdPopulation is the 2021 household count, summed up from all 753", async () => {
    const all = await places();
    const nepal = all.find((p) => p.place_type === "country")!;
    // The local units' household population: the national census total less
    // 239,098 people in institutions, who belong to no local government.
    expect(await householdPopulation(nepal.place_id)).toBe(28_925_480);
    const locals = all.filter((p) =>
      [
        "metropolitan",
        "sub_metropolitan",
        "municipality",
        "rural_municipality",
      ].includes(p.place_type),
    );
    const counts = await Promise.all(
      locals.map((p) => householdPopulation(p.place_id)),
    );
    expect(counts.filter((n) => n != null && n > 0).length).toBe(753);
    // A district is the sum of its own local governments, not its census total.
    for (const d of all.filter((p) => p.place_type === "district")) {
      const mine = locals.filter((l) => l.parent_place_id === d.place_id);
      const sum = (
        await Promise.all(mine.map((l) => householdPopulation(l.place_id)))
      ).reduce((a, n) => a! + (n ?? 0), 0);
      expect(await householdPopulation(d.place_id), d.name_en).toBe(sum);
    }
    // Nationally, FY 2081/82 spending comes to about Rs 15,100 a person.
    const b = (await budgetFor(nepal.place_id))!;
    expect(b.spentYear!.spent! / 28_925_480).toBeCloseTo(15_122, -1);
  });

  it("finds exactly the national fiscal-year series, and fails closed", async () => {
    const ids = await fiscalSeriesIndicators();
    // NRB's fiscal-year CPI and the 18 series ADB's KIDB compiles, and
    // NRB's exports, imports and trade balance, and the remittances, current
    // account and balance of payments in rupees from its monthly tables, and
    // tourism earnings in rupees and in dollars. GDP
    // and the budget have renderers of their own and are not among them.
    expect(ids.size).toBe(27);
    expect(ids.has("cpi_inflation_fiscal_year")).toBe(true);
    expect(ids.has("merchandise_trade_balance_npr")).toBe(true);
    expect(ids.has(GDP_INDICATOR)).toBe(false);
    expect(ids.has(BUDGET_INDICATOR)).toBe(false);
    // One calendar-year or sub-national row disqualifies a series: it stays
    // held rather than reaching a page drawn for national fiscal years.
    const row = (indicator_id: string, period_type: string, place_id: string) => ({
      indicator_id,
      period_type,
      place_id,
      dataset_id: "x",
    });
    expect([
      ...nationalFiscalSeries(
        [
          row("a", "fiscal_year", "NP"),
          row("b", "fiscal_year", "NP"),
          row("b", "year", "NP"),
          row("c", "fiscal_year", "NP"),
          row("c", "fiscal_year", "NP-P1"),
          // The national year so far stays beside its whole years (ADR-0023);
          // a sub-national one disqualifies like any other row.
          row("d", "fiscal_year", "NP"),
          row("d", "fiscal_year_to_date", "NP"),
          row("e", "fiscal_year", "NP"),
          row("e", "fiscal_year_to_date", "NP-P1"),
        ],
        "NP",
      ),
    ]).toEqual(["a", "d"]);
  });

  it("gives ADB's citation for every fiscal series drawn from its KIDB", async () => {
    let kidb = 0;
    for (const id of await fiscalSeriesIndicators()) {
      const s = producerOf((await fiscalSeriesFor(id))!.latest.datasetId)!;
      if (s.licence !== "adb-kidb-terms") continue;
      kidb++;
      expect(requiredCredit(s), id).toMatch(
        /^Asian Development Bank: Key Indicators Database Online \(https:\/\/kidb\.adb\.org\), accessed \d{4}-\d{2}-\d{2}$/,
      );
    }
    // KIDB-backed series exist on this branch; none may go uncredited.
    expect(kidb).toBeGreaterThan(0);
  });

  it("labels every fiscal-series year as a fiscal year, with its status", async () => {
    for (const id of await fiscalSeriesIndicators()) {
      const s = (await fiscalSeriesFor(id))!;
      expect(s, id).not.toBeNull();
      for (const y of s.years) {
        expect(y.label, id).toBe(`FY ${fiscalYearLabel(y.periodStart)}`);
        expect(["actual", "provisional"], id).toContain(y.status);
      }
      expect(s.latest, id).toBe(s.years.at(-1));
    }
    // ADB reaches FY 2081/82; ADB's 2019 is FY 2075/76 (ADR-0011's seed).
    const growth = (await fiscalSeriesFor("gdp_growth_real"))!;
    expect(growth.years.map((y) => y.label)).toEqual([
      "FY 2075/76",
      "FY 2076/77",
      "FY 2077/78",
      "FY 2078/79",
      "FY 2079/80",
      "FY 2080/81",
      "FY 2081/82",
    ]);
    // The pandemic year contracted: the sign must survive to the page.
    expect(growth.years[1].value).toBeLessThan(0);
    // CPI's headline is the overall index, never one of its groups, and the
    // two groups come beside it as parts.
    const cpi = (await fiscalSeriesFor("cpi_inflation_fiscal_year"))!;
    expect(cpi.years).toHaveLength(8);
    expect(cpi.parts.map((p) => p.memberId).sort()).toEqual([
      "food_beverages",
      "non_food_services",
    ]);
    expect(cpi.parts.every((p) => p.years.length === 8)).toBe(true);
    // Not a fiscal series, so no route to a held figure through here.
    expect(await fiscalSeriesFor(GDP_INDICATOR)).toBeNull();
    expect(await fiscalSeriesFor("cpi_inflation_annual")).toBeNull();
  });

  it("headlines a fiscal series with its fiscal year, never a calendar year", async () => {
    const h = (await headlineOf("gdp_growth_real"))!;
    expect(h.period).toBe("FY 2081/82");
    expect(h.datasetId).toBe("adb-kidb-nso");
    const trade = (await headlineOf("merchandise_trade_balance_npr"))!;
    expect(trade.value).toBeLessThan(0);
    expect(trade.unit?.symbol).toBe("Rs ");
  });

  it("splits merchandise trade by partner and kind of goods", async () => {
    const exports = (await tradeSplitFor("merchandise_exports_npr"))!;
    const imports = (await tradeSplitFor("merchandise_imports_npr"))!;
    for (const t of [exports, imports]) {
      expect(t.partners.map((p) => p.memberId)).toEqual([
        "india",
        "china",
        "other_countries",
      ]);
      expect(t.partners.every((p) => p.years.length === 8)).toBe(true);
      expect(t.goods).toHaveLength(10);
      expect(t.latest.label).toBe("FY 2082/83");
      expect(t.latest.status).toBe("provisional");
      const partners = t.partners.reduce((n, p) => n + p.years.at(-1)!.value, 0);
      expect(Math.abs(partners - t.latest.value)).toBeLessThan(1e6);
    }
    // NRB's workbook: Rs 2,096,379.07 million in, Rs 315,290.47 million out,
    // led by machinery and by vegetable oils.
    expect(imports.latest.value / 1e6).toBeCloseTo(2_096_379.07, 1);
    expect(exports.latest.value / 1e6).toBeCloseTo(315_290.47, 1);
    expect(imports.goods[0].memberId).toBe("machinery_transport");
    expect(exports.goods[0].memberId).toBe("oils_fats");
    // A balance has partners and no kinds of goods; other series have neither.
    const balance = (await tradeSplitFor("merchandise_trade_balance_npr"))!;
    expect(balance.goods).toEqual([]);
    expect(balance.partners[0].years.at(-1)!.value).toBeLessThan(0);
    expect(await tradeSplitFor("cpi_inflation_fiscal_year")).toBeNull();
    expect(await tradeSplitFor("gdp_growth_real")).toBeNull();
  });

  it("lists every fiscal series in the search index", async () => {
    const file = path.join(__dirname, "..", "public", "search-index.json");
    const index = JSON.parse(fs.readFileSync(file, "utf8")) as {
      entries: { h: string }[];
    };
    const hrefs = new Set(index.entries.map((e) => e.h));
    for (const id of await fiscalSeriesIndicators()) {
      expect(hrefs.has(`/indicators/${id.replace(/_/g, "-")}/`), id).toBe(true);
    }
  });

  it("holds the same period types in data.ts and both index scripts", () => {
    for (const file of ["build-compare-index.mjs", "build-search-index.mjs"]) {
      const script = fs.readFileSync(
        path.join(__dirname, "..", "scripts", file),
        "utf8",
      );
      const block = script.match(
        /const HELD_PERIOD_TYPES = new Set\(\[([^\]]*)\]\)/,
      )![1];
      const types = [...block.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort();
      expect(types, file).toEqual([...HELD_PERIOD_TYPES].sort());
    }
  });
});

describe("election results", () => {
  it("returns all 165 FPTP constituencies, each in a province, each with a winner", async () => {
    const cs = await constituencyResults();
    expect(cs.length).toBe(165);
    // ECN's 2017 constituency delimitation, seats per province.
    const perProvince = new Map<string, number>();
    for (const c of cs) {
      expect(c.provinceId, `${c.name} province`).toBeTruthy();
      perProvince.set(c.province, (perProvince.get(c.province) ?? 0) + 1);
    }
    expect(Object.fromEntries(perProvince)).toEqual({
      Koshi: 28,
      Madhesh: 32,
      Bagmati: 33,
      Gandaki: 18,
      Lumbini: 26,
      Karnali: 12,
      "Sudur Paschim": 16,
    });
    for (const c of cs) {
      expect(c.member, `${c.name} elected member`).toBeTruthy();
      expect(c.winner.votes).toBeGreaterThan(0);
      expect(c.totalVotes).toBeGreaterThanOrEqual(c.winner.votes);
      expect(c.margin).toBeGreaterThan(0);
      expect(c.marginPct).toBeGreaterThan(0);
      expect(c.marginPct).toBeLessThanOrEqual(100);
      if (c.runnerUp) expect(c.winner.votes).toBeGreaterThan(c.runnerUp.votes);
    }
  });

  it("ranks candidates individually and keeps every vote in the denominator", async () => {
    const cs = await constituencyResults();
    for (const [name, party, margin] of [
      ["Mahottari 3", "party_2567", 26482],
      ["Kapilbastu 1", "independent", 18288],
      ["Myagdi 1", "party_2598", 14931],
    ] as const) {
      const c = cs.find((r) => r.name === name)!;
      expect(c.runnerUp?.partyId).toBe(party);
      expect(c.margin).toBe(margin);
      expect(c.marginPct).toBeCloseTo((100 * margin) / c.totalVotes, 9);
    }
  });

  it("constituency winners sum to the published national seat counts", async () => {
    const cs = await constituencyResults();
    const won = new Map<string, number>();
    for (const c of cs) {
      won.set(c.winner.partyId, (won.get(c.winner.partyId) ?? 0) + 1);
    }
    const published = await partyResultsFor("hor_fptp_seats_won");
    expect(published.length).toBeGreaterThan(0);
    for (const p of published) {
      expect(won.get(p.partyId), `${p.name} seats`).toBe(p.value);
    }
    expect([...won.values()].reduce((a, b) => a + b, 0)).toBe(165);
  });

  it("merges FPTP seats with PR votes per party, ranked by seats then votes", async () => {
    const rows = await partyNationalResults();
    // 57 parties contested PR; 2 FPTP winners (an independent and a
    // one-seat party) sit outside that list, hence more rows than 57.
    expect(rows.length).toBeGreaterThanOrEqual(57);
    expect(rows[0].fptpSeats).toBe(125);
    const seatSum = rows.reduce((a, r) => a + r.fptpSeats, 0);
    expect(seatSum).toBe(165);
    const shareSum = rows.reduce((a, r) => a + (r.prSharePct ?? 0), 0);
    expect(shareSum).toBeGreaterThan(99);
    expect(shareSum).toBeLessThanOrEqual(100.5);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].fptpSeats).toBeLessThanOrEqual(rows[i - 1].fptpSeats);
    }
  });
});

describe("density (audit F6)", () => {
  it("never rounds a sparse place to zero people per km²", () => {
    // Narpa Bhumi, Manang: about 0.5 people per km².
    expect(formatDensity(0.47)).toBe("0.5");
    expect(formatDensity(0.02)).toBe("<0.1");
    expect(formatDensity(9.94)).toBe("9.9");
    expect(formatDensity(12.4)).toBe("12");
    expect(formatDensity(5_169)).toBe("5,169");
    expect(formatDensity(null)).toBe("—");
  });
});

describe("metricMapFor, on a census breakdown", () => {
  it("maps the share the breakdown names, not the table's base, for all 77 districts", async () => {
    const districts = (await places()).filter((p) => p.place_type === "district");
    const map = await metricMapFor(
      districts,
      ["households_by_lighting", "households"],
      { maxWidth: 840, maxHeight: 560 },
    );
    const [lighting, households] = map!.metrics;
    expect(lighting.label).toBe("Electric lighting");
    expect(lighting.unit?.unit_id).toBe("percent");
    const values = Object.values(lighting.values);
    expect(values).toHaveLength(77);
    expect(Math.max(...values)).toBeLessThanOrEqual(100);
    expect(Math.min(...values)).toBeGreaterThan(0);
    const kathmandu = districts.find((d) => d.name_en === "Kathmandu")!;
    expect(lighting.values[kathmandu.place_id]).toBeCloseTo(99.7, 1);
    // An indicator that is not a breakdown still maps its own value.
    expect(households.values[kathmandu.place_id]).toBeGreaterThan(400_000);
  });
});

describe("metricMapFor, group outlines", () => {
  it("draws the seven provinces around 77 districts, and nothing around one district's local governments", async () => {
    const all = await places();
    const frame = { maxWidth: 840, maxHeight: 560 };
    const districts = all.filter((p) => p.place_type === "district");
    const national = await metricMapFor(districts, ["population"], frame);
    expect(national!.groups).toHaveLength(7);
    expect(national!.groups.every((d) => d.startsWith("M"))).toBe(true);
    const humla = districts.find((d) => d.name_en === "Humla")!;
    const locals = all.filter((p) => p.parent_place_id === humla.place_id);
    const local = await metricMapFor(locals, ["population"], frame);
    expect(local!.groups).toHaveLength(0);
  });
});

describe("health facility register", () => {
  it("gives every place each type, public and private, adding up", async () => {
    const measured = (await places()).filter(
      (p) => !["protected_area", "electoral_constituency"].includes(p.place_type),
    );
    let locals = 0;
    for (const p of measured) {
      const h = (await healthFor(p.place_id))!;
      expect(h, p.name_en).not.toBeNull();
      expect(
        h.types.reduce((n, t) => n + t.all, 0),
        p.name_en,
      ).toBe(h.all);
      for (const t of h.types) expect(t.government + t.other).toBe(t.all);
      expect(h.primaryCare, p.name_en).toBeGreaterThan(0);
      if (p.admin_level === 3) locals += h.all;
    }
    const nepal = (await healthFor((await country())!.place_id))!;
    expect(locals).toBe(nepal.all);
    expect(nepal.label).toMatch(/^[A-Z][a-z]+ 20\d\d$/);
  });
});

describe("disaster records (ADR-0018)", () => {
  it("gives a local government one total to 2022, and says nothing where none exists", async () => {
    const all = await places();
    const local = all.filter((p) => LOCAL_TYPES.has(p.place_type));
    const missing: string[] = [];
    for (const p of local) {
      const d = await disastersFor(p.place_id);
      if (!d) missing.push(p.name_en!);
      else {
        expect(d.label, p.name_en!).toBe("2018 to 2022");
        expect(d.years, p.name_en!).toEqual([]);
      }
    }
    // Remote, thinly populated places; no record is not a zero.
    expect(missing.sort()).toEqual([
      "Chharka Tangsong",
      "Dolpo Buddha",
      "Kaike",
      "Lomanthang",
      "Narpa Bhumi",
      "Ngisyang",
    ]);
  });

  it("holds the 2023 Jajarkot earthquake and the national total", async () => {
    const nepal = (await disastersFor((await country())!.place_id))!;
    expect(nepal.years[0].year).toBe(2018);
    // The government's count for the November 2023 earthquake was 154 deaths.
    const quake = nepal.years
      .find((y) => y.year === 2023)!
      .hazards.find((h) => h.id === "earthquake")!;
    expect(quake.count.deaths).toBeGreaterThanOrEqual(154);
    expect(quake.count.deaths).toBeLessThan(165);
    // Kinds add up to the total in every year.
    for (const y of nepal.years)
      expect(y.hazards.reduce((n, h) => n + h.count.deaths, 0)).toBe(y.all.deaths);
    // Reports, not a census, wherever the latest year is quoted.
    const h = nationalHeadline(DISASTER_INDICATOR, {
      pop: null,
      series: [],
      profile: [],
      units: await units(),
      disasters: nepal,
    } as unknown as Parameters<typeof nationalHeadline>[1])!;
    expect(h.status).toBe("recorded");
    expect(h.value).toBe(nepal.years.at(-1)!.all.deaths);
    let provincial = 0;
    for (const p of await provinces())
      provincial += (await disastersFor(p.place_id))!.total.deaths;
    expect(provincial).toBe(nepal.total.deaths);
  });
});

describe("rainfall", () => {
  it("reaches every province and district, and no local government", async () => {
    const measured = (await places()).filter((p) =>
      ["country", "province", "district"].includes(p.place_type),
    );
    expect(measured.length).toBe(85);
    for (const p of measured) {
      const r = (await rainfallFor(p.place_id))!;
      expect(r, p.name_en).not.toBeNull();
      // No gap: a missing year would close up on the axis unnoticed.
      for (const series of [r.annual, r.monsoon]) {
        expect(series[0].year).toBe(1981);
        expect(series.at(-1)!.year - 1980, p.name_en).toBe(series.length);
      }
    }
    const local = (await places()).find((p) => p.place_type === "metropolitan")!;
    expect(await rainfallFor(local.place_id)).toBeNull();
  });

  it("holds each average to the mean of its own 1989 to 2018 totals", async () => {
    const r = (await rainfallFor((await country())!.place_id))!;
    const mean = (rows: { year: number; mm: number }[]) => {
      const base = rows.filter((y) => y.year >= 1989 && y.year <= 2018);
      expect(base.length).toBe(30);
      return base.reduce((s, y) => s + y.mm, 0) / 30;
    };
    // Twelve months, each rounded to 0.1 mm.
    expect(Math.abs(mean(r.annual) - r.averageYear)).toBeLessThan(0.7);
    expect(Math.abs(mean(r.monsoon) - r.averageMonsoon)).toBeLessThan(0.3);
  });

  it("is cited, and its headline carries its unit", async () => {
    expect(await datasetsOf([RAINFALL_INDICATOR])).toEqual(["wfp-rainfall-npl"]);
    const mm = (await units()).find((u) => u.unit_id === "millimetres")!;
    expect(exactValue(1445.5, mm)).toBe("1,446 mm");
  });

  it("says about average where the difference rounds to nothing", () => {
    expect(againstAverage(1004, 1000)).toBe("about average");
    expect(againstAverage(1120, 1000)).toBe("12% above average");
    expect(againstAverage(790, 1000)).toBe("21% below average");
  });
});

describe("poverty estimates (ADR-0017)", () => {
  it("gives every place a rate and the range it lies in", async () => {
    const measured = (await places()).filter(
      (p) => !["protected_area", "electoral_constituency"].includes(p.place_type),
    );
    expect(measured.length).toBe(838);
    for (const p of measured) {
      const e = await povertyFor(p.place_id);
      expect(e, p.name_en).not.toBeNull();
      expect(e!.rate.low).toBeLessThanOrEqual(e!.rate.value);
      expect(e!.rate.high).toBeGreaterThanOrEqual(e!.rate.value);
      expect(e!.modelled, p.name_en).toBe(p.admin_level! >= 2);
      expect(e!.people !== null, p.name_en).toBe(p.admin_level! >= 2);
    }
  });

  it("carries NSO's national rate and the survey year", async () => {
    const e = (await povertyFor((await country())!.place_id))!;
    expect(e.rate).toEqual({ value: 20.27, low: 18.65, high: 21.89 });
    expect(e.label).toBe("2022/23");
  });

  it("separates places from Nepal only when the ranges do not overlap", () => {
    const nepal = { value: 20, low: 18, high: 22 };
    expect(againstNepal({ value: 30, low: 21, high: 39 }, nepal)).toBe("unclear");
    expect(againstNepal({ value: 30, low: 23, high: 37 }, nepal)).toBe("above");
    expect(againstNepal({ value: 10, low: 5, high: 15 }, nepal)).toBe("below");
  });
});
