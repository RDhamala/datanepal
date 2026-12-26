/**
 * Build-time data access.
 *
 * Reads the published Parquet from publish/dist/. Runs only during
 * `next build` -- nothing here reaches the browser.
 *
 * Parquet rather than JSON: JSON was fine at 4,590 observations and breaks at
 * ward scale, where a million-plus rows becomes hundreds of megabytes to parse.
 * hyparquet is pure JavaScript, so there is no native binding to fail in CI.
 */

import { heldIds, idsWith, siteDatasets, siteIndicators } from "./registry";
import fs from "node:fs";
import path from "node:path";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { displayBoundaries } from "./display-boundaries";
import {
  AGE_BANDS,
  formatPeriod,
  pickAggregate,
  pickHeadline,
  pickLaterEstimate,
  pickMember,
  specificity,
  statusLabel,
} from "./format";

const DIST = path.join(process.cwd(), "..", "publish", "dist");

/* ------------------------------------------------------------------- types */

export type Place = {
  place_id: string;
  place_type: string;
  admin_level: number | null;
  name_en: string;
  name_ne: string | null;
  slug: string;
  parent_place_id: string | null;
  parent_name_en: string | null;
  parent_slug: string | null;
  ocha_pcode: string | null;
  area_sqkm: number | null;
  center_lat: number | null;
  center_lon: number | null;
  /** Half-open validity: `[valid_from, valid_to)`. See docs/adr/0008. */
  valid_from: string | null;
  valid_to: string | null;
  is_current: boolean;
  /** Set only where a place has exactly one successor; NULL for a split. */
  superseded_by_place_id: string | null;
};

export type Observation = {
  observation_id: string;
  dataset_id: string;
  indicator_id: string;
  place_id: string | null;
  period_start: string;
  period_end: string;
  period_type: string;
  value_numeric: number | null;
  value_text: string | null;
  unit_id: string;
  status: string;
  /**
   * Canonical fingerprint of the dimension set, e.g. `age_band=all|sex=female`,
   * or `none`. Members are sorted, so the key is stable and can be matched
   * directly -- which is why a page never has to join observation_dimensions.
   */
  dimension_key: string;
};

export type Indicator = {
  indicator_id: string;
  dataset_id: string;
  topic_id: string;
  name_en: string;
  name_ne: string | null;
  short_name_en: string | null;
  definition: string | null;
  default_unit_id: string;
  value_type: string;
  is_additive: boolean;
  notes: string | null;
};

export type PlaceBoundary = {
  place_id: string;
  admin_level: number;
  place_type: string;
  name_en: string;
  name_ne: string | null;
  slug: string;
  parent_place_id: string | null;
  ocha_pcode: string;
  /** GeoJSON MultiPolygon as a string, lon/lat. */
  geometry_geojson: string;
};

export type Topic = {
  topic_id: string;
  name_en: string;
  name_ne: string | null;
  slug: string;
  description: string | null;
  sort_order: number;
  status: "live" | "planned";
  indicator_count: number;
  observation_count: number;
};

// Defined in lib/types.ts so a client component can import the shape without
// importing this module, which reads Parquet from disk.
import type { Unit } from "./types";
import type { SchoolYear, Schools } from "./schools";
import type { Farms } from "./farms";
export type { Unit };

export type PublishedTable = {
  table: string;
  title: string;
  title_ne: string | null;
  description: string | null;
  grain: string | null;
  sources: string[];
  effective_licence: string;
  share_alike: boolean;
  contributing_licences: string[];
  attribution: string[];
  caveats: string[];
  row_count: number;
  parquet: string | null;
  json: string | null;
  bytes: number;
};

export type SourceDataset = {
  dataset_id: string;
  title: string;

  // Who produced the data. Attribution follows this, never the acquisition path.
  publisher: string;
  publisher_org_id: string;
  publisher_name_ne: string | null;
  publisher_homepage: string | null;
  source_tier: "A" | "B" | "C" | "D" | null;

  // Where DataNepal obtained this copy. Drives freshness and fragility, not
  // attribution.
  acquired_from: string;
  acquired_from_org_id: string;
  acquisition_method: string | null;
  acquisition_url: string | null;
  acquired_indirectly: boolean;

  url: string;
  licence: string;
  licence_statement_url: string | null;
  commercial_reuse: string | null;
  rights_review_status: string | null;
  retrieved: string;
  vintage: string;
  time_coverage: string | null;
  geographic_granularity: string | null;
  methodology_url: string | null;
  update_frequency: string | null;
  revises_published_values: boolean;
  caveats: string[];
};

export type Manifest = {
  generated_at: string;
  table_count: number;
  tables: PublishedTable[];
  history: { table: string; row_count: number; parquet: string; bytes?: number } | null;
  sources: SourceDataset[];
};

/* -------------------------------------------------------------- parquet io */

/**
 * Normalise values coming out of Parquet.
 *
 * Two traps, both silent:
 *
 * BIGINT arrives as JavaScript BigInt, which throws on contact with a plain
 * number ("Cannot mix BigInt and other types"). At least that one is loud.
 *
 * DATE arrives as a JavaScript Date at UTC midnight, which in any negative-UTC
 * offset renders as the *previous day* in local time. `1965-01-01` becomes
 * `Thu Dec 31 1964 18:00:00 GMT-0600`, so `.getFullYear()` returns 1964. Every
 * year in every time series would be off by one, only for developers west of
 * Greenwich, and nothing would error. Convert to an ISO date string using UTC
 * components so the value means what the warehouse said it meant.
 */
function normaliseRow(row: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "bigint") {
      if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error(`${key} exceeds Number.MAX_SAFE_INTEGER (${value})`);
      }
      row[key] = Number(value);
    } else if (value instanceof Date) {
      row[key] = value.toISOString().slice(0, 10);
    }
  }
  return row;
}

async function readParquet<T>(file: string): Promise<T[]> {
  const full = path.join(DIST, file);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing ${file} in publish/dist. Run \`make data\` first.`);
  }
  const rows = await parquetReadObjects({ file: await asyncBufferFromFile(full) });
  return rows.map((r) => normaliseRow(r as Record<string, unknown>)) as T[];
}

// Cache the promise, not the value: Next renders pages concurrently, so caching
// the value lets several callers each start their own read.
const cache = new Map<string, Promise<unknown[]>>();

export function table<T>(file: string): Promise<T[]> {
  if (!cache.has(file)) cache.set(file, readParquet<T>(file));
  return cache.get(file) as Promise<T[]>;
}

/* --------------------------------------------------- observation indexes */

/*
  Numeric observations grouped by place, and by place and indicator, built
  once per observations array and shared by every page.

  The build used to answer "this place's values" by filtering the whole array,
  once per place and often once per indicator per place. That is fine at a few
  thousand rows and quadratic in practice: 838 pages, each scanning ~57,000
  observations several times over, and a place-page test timed out in CI the
  week the household tables doubled the array. Ward-level data multiplies both
  the rows and the pages by about nine, so the scan had to go before the data
  arrived rather than after.

  Keyed on the array in a WeakMap, so a rebuilt export gets fresh indexes and
  nothing is invalidated by hand. Groups keep the array's original order, so
  every caller sees exactly the rows, in exactly the order, a filter would have
  produced. They are frozen: callers share them, and an in-place sort by one
  page would otherwise reorder another page's data -- this way it throws.
*/
type ObservationIndex = {
  byPlace: Map<string, Observation[]>;
  byPlaceIndicator: Map<string, Observation[]>;
  byIndicator: Map<string, Observation[]>;
};

const NONE: Observation[] = Object.freeze([]) as unknown as Observation[];
const observationIndexes = new WeakMap<Observation[], ObservationIndex>();

function indexOf(obs: Observation[]): ObservationIndex {
  let index = observationIndexes.get(obs);
  if (index) return index;
  index = { byPlace: new Map(), byPlaceIndicator: new Map(), byIndicator: new Map() };
  const add = (map: Map<string, Observation[]>, key: string, o: Observation) => {
    const list = map.get(key);
    if (list) list.push(o);
    else map.set(key, [o]);
  };
  for (const o of obs) {
    if (o.value_numeric === null) continue;
    add(index.byIndicator, o.indicator_id, o);
    if (!o.place_id) continue;
    add(index.byPlace, o.place_id, o);
    add(index.byPlaceIndicator, `${o.place_id}|${o.indicator_id}`, o);
  }
  for (const map of Object.values(index)) {
    for (const list of map.values()) Object.freeze(list);
  }
  observationIndexes.set(obs, index);
  return index;
}

/**
 * A place's numeric observations, optionally for one indicator, in the order
 * the export holds them. The same rows `obs.filter(...)` on place, indicator
 * and `value_numeric !== null` would return. Shared and frozen: copy before
 * sorting.
 */
export function numericAt(
  obs: Observation[],
  placeId: string,
  indicatorId?: string,
): Observation[] {
  const index = indexOf(obs);
  return (
    (indicatorId === undefined
      ? index.byPlace.get(placeId)
      : index.byPlaceIndicator.get(`${placeId}|${indicatorId}`)) ?? NONE
  );
}

/** Every numeric observation of one indicator, at any place or none. */
export function numericOf(obs: Observation[], indicatorId: string): Observation[] {
  return indexOf(obs).byIndicator.get(indicatorId) ?? NONE;
}

/*
  observation_dimensions, grouped by observation once. compositionFor rebuilt
  this map from the whole table on every call -- four calls per place page for
  the household partitions alone.
*/
let dimensionIndex: Promise<Map<string, Map<string, string>>> | undefined;

export function dimensionsByObservation(): Promise<Map<string, Map<string, string>>> {
  dimensionIndex ??= table<{
    observation_id: string;
    dimension_id: string;
    member_id: string;
  }>("observation_dimensions.parquet").then((dims) => {
    const byObs = new Map<string, Map<string, string>>();
    for (const d of dims) {
      let m = byObs.get(d.observation_id);
      if (!m) byObs.set(d.observation_id, (m = new Map()));
      m.set(d.dimension_id, d.member_id);
    }
    return byObs;
  });
  return dimensionIndex;
}

/**
 * Every place, including ones that no longer exist. Rarely what you want --
 * see `places()`.
 */
export const allPlaces = () => table<Place>("places.parquet");

/**
 * Currently-valid places. This is the default because the alternative failed
 * open: `places.parquet` gained historical rows in ADR-0008, and every one of
 * the forty-odd call sites here would have had to remember to exclude them.
 * The one that forgot would not throw -- it would render an extra map feature,
 * or statically generate a page for a district abolished in 2015.
 *
 * Wards are left out too, for the same reason: 6,743 of them share this table
 * and are shown inside their local government, not on pages of their own.
 * scripts/build-wards.mjs reads their figures from ward_observations.parquet
 * (docs/adr/0015). Nor are the 25 market towns, which are points with a price
 * list and no page of their own (docs/adr/0020); lib/food-prices.ts reads them.
 *
 * Filtered once, cached separately, so the cost is a single pass per build.
 */
let currentPlacesCache: Promise<Place[]> | undefined;
export const places = (): Promise<Place[]> => {
  currentPlacesCache ??= allPlaces().then((rows) =>
    rows.filter((p) => p.is_current && !["ward", "market"].includes(p.place_type)),
  );
  return currentPlacesCache;
};
/*
  Period types the generic accessors hold back from reader pages (not from
  publish/dist, which carries them with full provenance).

  Fiscal years arrived with the budget datasets (ADR-0011). The generic page
  code reads a figure's period as the first four characters of period_start,
  which would caption FY 2082/83 as "2025", and much of it would also compare
  across statuses that budgets mix on purpose (allocation beside actual). So a
  fiscal-year figure reaches a page only through budgetFor() below, which
  labels every period with formatPeriod and every value with its status.
  multi_year is held for the same reason: the poverty survey ran from July 2022
  to June 2023, and its figures carry a margin of error no generic chart shows
  (ADR-0017). They reach a page only through povertyFor().
  month is held because a town's food price is not a figure for a place that
  has a page, and "2026" is not its period. See lib/food-prices.ts.
  season is the monsoon, four months of a year, which a generic chart would
  label as the whole year. It reaches a page only through rainfallFor().
  fiscal_year_to_date is NRB's fiscal year so far (ADR-0023): four months of
  remittances beside a whole year would read as a collapse. It reaches a page
  only through yearToDateFor() in lib/nrb-months.ts, as does NRB's monthly
  CPI and reserves, whose months are Nepali months.
  Remove an entry, and the same entry in scripts/build-compare-index.mjs and
  scripts/build-search-index.mjs, only once every generic path does the same.
  data.test.ts keeps the three in step.
*/
export const HELD_PERIOD_TYPES: ReadonlySet<string> = new Set([
  "fiscal_year",
  "fiscal_year_to_date",
  "month",
  "multi_year",
  "season",
]);

/*
  Datasets drawn only by a view of their own. Disaster records are yearly like
  a World Bank series, but a generic page would read a missing year as nothing
  having happened, rank places by how well they report, and set a local
  government's five-year total beside its district's single year. They reach a
  page only through disastersFor(), which carries the period with every count.
  The health facility register lists private places only once they register, so
  ranking its total would rank paperwork; healthFor() keeps the two apart.
  Each says so in its web/datasets/<name>/site.json, which the two index
  scripts read as well.

  An indicator can be held the same way within a dataset whose others are not:
  the census counts moves within Nepal in tables that share a total, and only
  movesFor() (lib/moves.ts) keeps each beside the people it describes. Marking
  one `ownView` or `page: false` holds it.
*/
export const OWN_VIEW_DATASETS: ReadonlySet<string> = new Set(
  idsWith(siteDatasets, "ownView"),
);
export const HELD_INDICATORS: ReadonlySet<string> = new Set(heldIds(siteIndicators));
const isHeld = (o: Pick<Observation, "period_type" | "dataset_id" | "indicator_id">) =>
  HELD_PERIOD_TYPES.has(o.period_type) ||
  OWN_VIEW_DATASETS.has(o.dataset_id) ||
  HELD_INDICATORS.has(o.indicator_id);

/*
  Indicators whose held observations have a renderer of their own, and so are
  listed, searched and given a page even though no generic accessor shows
  their figures. The budget indicator is drawn from budgetFor() on place
  pages, on its indicator page and on the Government topic hub; provincial
  GDP is drawn from gdpFor() on its indicator page and the Economy hub.
  An indicator marked `ownView` in its web/datasets/<name>/site.json without
  such a renderer would publish an empty page. National fiscal-year series have a renderer of
  their own too, but are found by shape rather than listed: see
  nationalFiscalSeries below.
*/
export const OWN_VIEW_INDICATORS: ReadonlySet<string> = new Set(
  idsWith(siteIndicators, "ownView"),
);

/*
  Datasets held back from reader pages (not from publish/dist, which keeps
  them with full provenance).

  cod-ps-npl is UNFPA's 2023 population projection. Beside the 2021 census
  it implies +5.9% in about 1.6 years -- roughly 3.7% a year against 0.92%
  between censuses -- and every one of its 85 places sits 1.4% to 10.1%
  above its census count (audit of 21 December 2026, F1). It is most likely
  projected from the 2011 base. Labelled "projection", it still read as the
  newer, better figure. The census carries population and age bands for all
  838 places, so nothing on a page depends on it. Return it only once
  assert_projection_growth_is_plausible passes against a new vintage.

  wfp-rainfall-npl is held for a different reason: a year's rain means little
  without its long-run average, which no generic chart draws. rainfallFor()
  reads it.
*/
export const HELD_DATASETS: ReadonlySet<string> = new Set(
  idsWith(siteDatasets, "held"),
);

/*
  National fiscal-year series: indicators every one of whose observations is
  a fiscal year for Nepal itself (NRB's fiscal-year CPI; NSO's national
  accounts and NRB's trade and current account, via ADB's KIDB). They are
  held from the generic accessors like every fiscal year, and drawn instead
  by fiscalSeriesFor() below on their indicator pages and the Economy hub,
  which label each period with formatPeriod and each value with its status.

  Found by shape rather than listed, so the rule fails closed: an indicator
  with any calendar-year or sub-national observation is not one, stays held,
  and a new fiscal-year series published below the national level gets no
  page until something renders it. The same rule is in
  scripts/build-search-index.mjs; data.test.ts checks the search index lists
  what this returns.
*/
export function nationalFiscalSeries(
  rows: Pick<Observation, "indicator_id" | "period_type" | "place_id" | "dataset_id">[],
  countryId: string | undefined,
): Set<string> {
  const fiscal = new Set<string>();
  const other = new Set<string>();
  for (const o of rows) {
    if (HELD_DATASETS.has(o.dataset_id)) continue;
    // The year so far belongs beside the whole years it leads to; its own
    // view draws it (lib/nrb-months.ts), and fiscalRows leaves it out.
    if (o.period_type === "fiscal_year_to_date" && o.place_id === countryId) continue;
    const national = o.period_type === "fiscal_year" && o.place_id === countryId;
    (national ? fiscal : other).add(o.indicator_id);
  }
  return new Set(
    [...fiscal].filter((id) => !other.has(id) && !OWN_VIEW_INDICATORS.has(id)),
  );
}

let fiscalSeriesIds: Promise<ReadonlySet<string>> | undefined;
export const fiscalSeriesIndicators = (): Promise<ReadonlySet<string>> =>
  (fiscalSeriesIds ??= Promise.all([
    table<Observation>("observations.parquet"),
    country(),
  ]).then(([rows, np]) => nationalFiscalSeries(rows, np?.place_id)));

// Filtered once and cached as one array: the observation indexes are keyed on
// the array itself, and a fresh filter per call would rebuild them per call.
let shownObservations: Promise<Observation[]> | undefined;
export const observations = (): Promise<Observation[]> =>
  (shownObservations ??= table<Observation>("observations.parquet").then((rows) =>
    rows.filter((o) => !isHeld(o) && !HELD_DATASETS.has(o.dataset_id)),
  ));

// An indicator whose every observation is held would otherwise get a page,
// a topic listing and a search entry with nothing on them.
let shownIndicators: Promise<Indicator[]> | undefined;
export const indicators = (): Promise<Indicator[]> =>
  (shownIndicators ??= Promise.all([
    table<Indicator>("indicators.parquet"),
    table<Observation>("observations.parquet"),
    fiscalSeriesIndicators(),
  ]).then(([all, obs, fiscal]) => {
    const held = new Set<string>();
    const shown = new Set<string>();
    for (const o of obs) (isHeld(o) ? held : shown).add(o.indicator_id);
    return all.filter(
      (i) =>
        shown.has(i.indicator_id) ||
        !held.has(i.indicator_id) ||
        OWN_VIEW_INDICATORS.has(i.indicator_id) ||
        fiscal.has(i.indicator_id),
    );
  }));
export const units = () => table<Unit>("units.parquet");
export const dimensionMembers = () =>
  table<{
    dimension_id: string;
    member_id: string;
    name_en: string;
    name_ne: string | null;
    sort_order: number;
  }>("dimension_members.parquet");
// The export counts every indicator and observation, held ones included; a
// topic card must count what its pages actually show.
let shownTopics: Promise<Topic[]> | undefined;
export const topics = (): Promise<Topic[]> =>
  (shownTopics ??= Promise.all([
    table<Topic>("topics.parquet"),
    table<Indicator>("indicators.parquet"),
    table<Observation>("observations.parquet"),
    indicators(),
    fiscalSeriesIndicators(),
  ]).then(([all, allIndicators, obs, shown, fiscal]) => {
    const topicOf = new Map(allIndicators.map((i) => [i.indicator_id, i.topic_id]));
    const heldObs = new Map<string, number>();
    for (const o of obs) {
      if (!isHeld(o)) continue;
      if (OWN_VIEW_INDICATORS.has(o.indicator_id)) continue;
      if (fiscal.has(o.indicator_id)) continue;
      const t = topicOf.get(o.indicator_id);
      if (t) heldObs.set(t, (heldObs.get(t) ?? 0) + 1);
    }
    const shownIds = new Set(shown.map((i) => i.indicator_id));
    const heldIndicators = new Map<string, number>();
    for (const i of allIndicators) {
      if (!shownIds.has(i.indicator_id))
        heldIndicators.set(i.topic_id, (heldIndicators.get(i.topic_id) ?? 0) + 1);
    }
    return all.map((t) => ({
      ...t,
      indicator_count: t.indicator_count - (heldIndicators.get(t.topic_id) ?? 0),
      observation_count: t.observation_count - (heldObs.get(t.topic_id) ?? 0),
    }));
  }));

/* ------------------------------------------------------------ budgets */

export const BUDGET_INDICATOR = "federal_transfers_to_local_governments";
/*
  What local governments spent, from every source: their own revenue, revenue
  shared with them, and federal and provincial grants (FCGO schedule 4.1).
  Read only through budgetFor, beside the grants and never added to them. The spending
  page uses the same fiscal-year series as the place profiles.
*/
export const SPENDING_INDICATOR = "local_government_expenditure";

/** Coverage only. Keep grants and actual spending separate by indicator ID. */
export const budgetObservations = async (): Promise<Observation[]> =>
  [...(await budgetRows()).values()].flat();
export const GRANT_TYPES = [
  "equalization",
  "conditional",
  "special",
  "complementary",
] as const;
export type GrantType = (typeof GRANT_TYPES)[number];

export type BudgetYear = {
  /** "FY 2082/83", from formatPeriod: never the calendar year. */
  label: string;
  periodStart: string;
  allocated: number;
  byGrant: Record<GrantType, number>;
  current: number;
  capital: number;
  /** The dataset that published this year's allocation (ADR-0011: MoF). */
  datasetId: string;
  /** FCGO's release for the same year, where the statement is ingested. */
  released: number | null;
  /** The dataset that published the release, where there is one. */
  releaseDatasetId: string | null;
  /** Total spent by the local governments that year, from all sources. */
  spent: number | null;
};

/** One year of local governments' total spending, from all sources. */
export type SpendingYear = {
  /** "FY 2081/82", from formatPeriod. */
  label: string;
  periodStart: string;
  datasetId: string;
  spent: number;
};

export type Budget = {
  /** Oldest first. */
  years: BudgetYear[];
  /** The latest year with both an allocation and a release. */
  releasedYear: BudgetYear | null;
  /** The latest year whose total spending is published. */
  spentYear: BudgetYear | null;
  /** Every year of total spending, oldest first -- including years before
      the first allocation, which have no BudgetYear. */
  spending: SpendingYear[];
};

/*
  Federal grants to the local governments of a place: MoF's allocation for
  each fiscal year, and FCGO's release where one is published.

  The one route by which fiscal-year observations reach a page (see
  HELD_PERIOD_TYPES). An allocation and a release are the same indicator told
  apart by status (ADR-0011), so they are read here by status and dataset and
  never added together. A district's or province's figure is the sum over its
  local governments, as the pipeline publishes it: grants to the provincial
  government itself are not in these datasets.
*/
let budgetIndex: Promise<Map<string, Observation[]>> | undefined;
const budgetRows = () =>
  (budgetIndex ??= table<Observation>("observations.parquet").then((rows) => {
    const byPlace = new Map<string, Observation[]>();
    for (const o of rows) {
      if (o.indicator_id !== BUDGET_INDICATOR && o.indicator_id !== SPENDING_INDICATOR)
        continue;
      if (!o.place_id) continue;
      const list = byPlace.get(o.place_id) ?? [];
      list.push(o);
      byPlace.set(o.place_id, list);
    }
    return byPlace;
  }));

export async function budgetFor(placeId: string): Promise<Budget | null> {
  const rows = (await budgetRows()).get(placeId) ?? [];
  const grants = rows.filter((o) => o.indicator_id === BUDGET_INDICATOR);
  const allocations = grants.filter((o) => o.status === "allocation");
  if (!allocations.length) return null;
  const member = (status: string, key: string, start: string) =>
    grants.find(
      (o) => o.status === status && o.dimension_key === key && o.period_start === start,
    )?.value_numeric ?? null;
  const spentIn = (start: string) =>
    rows.find(
      (o) =>
        o.indicator_id === SPENDING_INDICATOR &&
        o.status === "actual" &&
        o.period_start === start,
    )?.value_numeric ?? null;
  const starts = [...new Set(allocations.map((o) => o.period_start))].sort();
  const years: BudgetYear[] = starts.map((start) => {
    const v = (key: string) => member("allocation", key, start) ?? 0;
    const sample = allocations.find((o) => o.period_start === start)!;
    const releaseRow = grants.find(
      (o) =>
        o.status === "actual" &&
        o.dimension_key === "expenditure_class=all|grant_type=all" &&
        o.period_start === start,
    );
    return {
      label: formatPeriod(sample),
      periodStart: start,
      datasetId: sample.dataset_id,
      allocated: v("expenditure_class=all|grant_type=all"),
      byGrant: Object.fromEntries(
        GRANT_TYPES.map((g) => [g, v(`expenditure_class=all|grant_type=${g}`)]),
      ) as Record<GrantType, number>,
      current: v("expenditure_class=current|grant_type=all"),
      capital: v("expenditure_class=capital|grant_type=all"),
      released: member("actual", "expenditure_class=all|grant_type=all", start),
      releaseDatasetId: releaseRow?.dataset_id ?? null,
      spent: spentIn(start),
    };
  });
  const withRelease = years.filter((y) => y.released != null && y.allocated > 0);
  const spending = rows
    .filter((o) => o.indicator_id === SPENDING_INDICATOR && o.status === "actual")
    .sort((a, b) => a.period_start.localeCompare(b.period_start))
    .map((o) => ({
      label: formatPeriod(o),
      periodStart: o.period_start,
      datasetId: o.dataset_id,
      spent: o.value_numeric!,
    }));
  return {
    years,
    releasedYear: withRelease.at(-1) ?? null,
    spentYear: years.filter((y) => y.spent != null).at(-1) ?? null,
    spending,
  };
}

/* ------------------------------------------------------ provincial GDP */

export const GDP_INDICATOR = "gdp_current_npr";

export type GdpYear = {
  /** "FY 2082/83", from formatPeriod: never the calendar year. */
  label: string;
  periodStart: string;
  /** Rupees at the prices of that year. */
  value: number;
  /** "actual", or "provisional" for the year NRB flags P. */
  status: string;
  /** The dataset that published this figure. */
  datasetId: string;
};

export type Gdp = {
  /** Oldest first. */
  years: GdpYear[];
  latest: GdpYear;
};

/** Every GDP observation, held period types included. */
export const gdpObservations = async (): Promise<Observation[]> =>
  [...(await gdpRows()).values()].flat();

/*
  NSO's provincial GDP, published through NRB: one figure per fiscal year for
  Nepal and each of the seven provinces, at current prices.

  The second route by which fiscal-year observations reach a page (see
  HELD_PERIOD_TYPES): every period is labelled by formatPeriod and every
  value carries its status, because the newest year is NRB's provisional
  estimate and must never read as settled. Values are at the prices of their
  own year, so a change between years mixes real growth with inflation --
  nothing here computes growth, and nothing should without a deflator.
*/
let gdpIndex: Promise<Map<string, Observation[]>> | undefined;
const gdpRows = () =>
  (gdpIndex ??= table<Observation>("observations.parquet").then((rows) => {
    const byPlace = new Map<string, Observation[]>();
    for (const o of rows) {
      if (o.indicator_id !== GDP_INDICATOR || !o.place_id) continue;
      const list = byPlace.get(o.place_id) ?? [];
      list.push(o);
      byPlace.set(o.place_id, list);
    }
    return byPlace;
  }));

export async function gdpFor(placeId: string): Promise<Gdp | null> {
  const rows = (await gdpRows()).get(placeId) ?? [];
  if (!rows.length) return null;
  const years = rows
    .filter((o) => o.value_numeric != null)
    .sort((a, b) => a.period_start.localeCompare(b.period_start))
    .map((o) => ({
      label: formatPeriod(o),
      periodStart: o.period_start,
      value: o.value_numeric!,
      status: o.status,
      datasetId: o.dataset_id,
    }));
  return years.length ? { years, latest: years.at(-1)! } : null;
}

/* ------------------------------------------------------------ poverty */

export const POVERTY_INDICATOR = "poverty_rate";
/** Counts modelled beside the rate. Shown with it, never on a page of its own. */
export const POVERTY_PEOPLE_INDICATOR = "people_in_poverty";

/** An estimate and the range it is 95% likely to lie in (ADR-0017). */
export type Estimate = { value: number; low: number; high: number };

export type Poverty = {
  /** "2022/23": the survey ran July 2022 to June 2023. */
  label: string;
  /** Percent of people below the national poverty line. */
  rate: Estimate;
  /** Modelled districts and local governments only. */
  people: Estimate | null;
  /** True where NSO modelled the rate; false where its survey measured it. */
  modelled: boolean;
};

let povertyIndex: Promise<Map<string, Poverty>> | undefined;
const povertyRows = () =>
  (povertyIndex ??= Promise.all([
    table<Observation>("observations.parquet"),
    table<{
      observation_id: string;
      lower_95: number;
      upper_95: number;
      interval_basis: string;
    }>("observation_intervals.parquet"),
  ]).then(([rows, intervals]) => {
    const range = new Map(intervals.map((i) => [i.observation_id, i]));
    const rates = new Map<string, Poverty>();
    const people = new Map<string, Estimate>();
    for (const o of rows) {
      const rate = o.indicator_id === POVERTY_INDICATOR;
      if ((!rate && o.indicator_id !== POVERTY_PEOPLE_INDICATOR) || !o.place_id)
        continue;
      const i = range.get(o.observation_id);
      // An estimate must never be drawn as if it were exact.
      if (!i || o.value_numeric == null)
        throw new Error(`Poverty estimate without its range: ${o.observation_id}`);
      const estimate = { value: o.value_numeric, low: i.lower_95, high: i.upper_95 };
      if (rate)
        rates.set(o.place_id, {
          label: formatPeriod(o),
          rate: estimate,
          people: null,
          modelled: i.interval_basis !== "published",
        });
      else people.set(o.place_id, estimate);
    }
    for (const [id, p] of rates) p.people = people.get(id) ?? null;
    return rates;
  }));

/** Every poverty rate, held period types included. */
export const povertyObservations = async (): Promise<Observation[]> =>
  (await table<Observation>("observations.parquet")).filter(
    (o) => o.indicator_id === POVERTY_INDICATOR,
  );

export async function povertyFor(placeId: string): Promise<Poverty | null> {
  return (await povertyRows()).get(placeId) ?? null;
}

/* ------------------------------------------------- health facilities */

export const HEALTH_INDICATOR = "health_facilities";

/** Each Flash indicator's national headline, from Nepal's schoolsFor(). */
const SCHOOL_HEADLINE: Record<string, (y: SchoolYear) => number | null> = {
  schools: (y) => y.schools.all,
  school_students: (y) => y.students.all,
  community_school_teachers: (y) => y.teachers?.all ?? null,
  community_school_students_per_teacher: (y) => y.bands[0].perTeacher,
};

/** Each agriculture census indicator's national headline, from Nepal's farmsFor(). */
const FARM_HEADLINE: Record<string, (f: Farms) => number | null> = {
  agricultural_holdings: (f) => f.holdings,
  agricultural_holding_area: (f) => f.land.value,
  agricultural_parcels: (f) => f.parcels,
};

export type Health = {
  /** "December 2026": when the register was read. */
  label: string;
  all: number;
  government: number;
  /** Public health posts, basic health centres and the like. */
  primaryCare: number;
  types: { id: string; name: string; all: number; government: number; other: number }[];
};

let healthIndex: Promise<Map<string, Health>> | undefined;
const healthRows = () =>
  (healthIndex ??= Promise.all([healthObservations(), healthTypes()]).then(
    ([rows, types]) => {
      // Every reading of the register is published; pages show the newest.
      const latest = rows.reduce(
        (d, o) => (o.period_start > d ? o.period_start : d),
        "",
      );
      const label = new Date(`${latest.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
        "en-GB",
        { month: "long", year: "numeric", timeZone: "UTC" },
      );
      const cells = new Map<string, Map<string, number>>();
      for (const o of rows) {
        if (o.period_start !== latest || !o.place_id || o.value_numeric == null)
          continue;
        const own = cells.get(o.place_id) ?? new Map<string, number>();
        own.set(o.dimension_key, o.value_numeric);
        cells.set(o.place_id, own);
      }
      const out = new Map<string, Health>();
      for (const [id, own] of cells) {
        const at = (type: string, operator: string) => {
          const v = own.get(`facility_type=${type}|operator=${operator}`);
          if (v === undefined)
            throw new Error(`Health facilities: ${id} lacks ${type}, ${operator}`);
          return v;
        };
        out.set(id, {
          label,
          all: at("all", "all"),
          government: at("all", "government"),
          primaryCare: at("primary_care", "government"),
          types: types.map((t) => ({
            id: t.member_id,
            name: t.name_en,
            all: at(t.member_id, "all"),
            government: at(t.member_id, "government"),
            other: at(t.member_id, "non_government"),
          })),
        });
      }
      return out;
    },
  ));

const healthTypes = async () =>
  (await dimensionMembers()).filter(
    (m) => m.dimension_id === "facility_type" && m.member_id !== "all",
  );

/** Every registered-facility count, held from the generic accessors. */
export const healthObservations = async (): Promise<Observation[]> =>
  (await table<Observation>("observations.parquet")).filter(
    (o) => o.indicator_id === HEALTH_INDICATOR,
  );

export async function healthFor(placeId: string): Promise<Health | null> {
  return (await healthRows()).get(placeId) ?? null;
}

/* ---------------------------------------------------------- disasters */

/** The page all four counts are shown on. */
export const DISASTER_INDICATOR = "disaster_deaths";

export type DisasterCount = {
  incidents: number;
  deaths: number;
  injuries: number;
  houses: number;
};
type Hazard = {
  id: string;
  name: string;
  /** Opens a sentence: "Landslides", "Lightning". */
  plural: string;
  /** Ends one: "landslides", "lightning". */
  phrase: string;
  count: DisasterCount;
};

export type Disasters = {
  /** "2018 to 2025". Local governments: "2018 to 2022" (ADR-0018). */
  label: string;
  /** Oldest first. Empty for a local government, which has one total. */
  years: { year: number; all: DisasterCount; hazards: Hazard[] }[];
  total: DisasterCount;
  /** Only the kinds with a record. A kind left out has none, which is not 0. */
  hazards: Hazard[];
};

const DISASTER_COUNT: Record<string, keyof DisasterCount> = {
  disaster_incidents: "incidents",
  disaster_deaths: "deaths",
  disaster_injuries: "injuries",
  disaster_houses_destroyed: "houses",
};
/** Kinds whose plural is not the name with an "s". */
const HAZARD_PLURAL: Record<string, string> = {
  lightning: "Lightning",
  heavy_rain: "Heavy rain",
};
const noDisasters = (): DisasterCount => ({
  incidents: 0,
  deaths: 0,
  injuries: 0,
  houses: 0,
});

let disasterIndex: Promise<Map<string, Disasters>> | undefined;
const disasterRows = () =>
  (disasterIndex ??= Promise.all([
    table<Observation>("observations.parquet"),
    dimensionMembers(),
  ]).then(([rows, members]) => {
    const hazards = members.filter(
      (m) => m.dimension_id === "hazard" && m.member_id !== "all",
    );
    // place -> period -> hazard -> counts
    const byPlace = new Map<string, Map<string, Map<string, DisasterCount>>>();
    for (const o of rows) {
      const key = DISASTER_COUNT[o.indicator_id];
      if (!key || !o.place_id || o.value_numeric == null) continue;
      const periods = byPlace.get(o.place_id) ?? new Map();
      byPlace.set(o.place_id, periods);
      const period = `${o.period_start.slice(0, 4)}-${o.period_end.slice(0, 4)}`;
      const kinds: Map<string, DisasterCount> = periods.get(period) ?? new Map();
      periods.set(period, kinds);
      const hazard = o.dimension_key.replace("hazard=", "");
      const count = kinds.get(hazard) ?? noDisasters();
      count[key] = o.value_numeric;
      kinds.set(hazard, count);
    }
    const listed = (kinds: Map<string, DisasterCount>): Hazard[] =>
      hazards.flatMap((h) => {
        const count = kinds.get(h.member_id);
        const plural = HAZARD_PLURAL[h.member_id] ?? `${h.name_en}s`;
        return count
          ? [
              {
                id: h.member_id,
                name: h.name_en,
                plural,
                phrase: plural.toLowerCase(),
                count,
              },
            ]
          : [];
      });
    const out = new Map<string, Disasters>();
    for (const [place, periods] of byPlace) {
      const sums = new Map<string, DisasterCount>();
      const years: Disasters["years"] = [];
      const keys = [...periods.keys()].sort();
      for (const period of keys) {
        const kinds = periods.get(period)!;
        const all = kinds.get("all");
        if (!all)
          throw new Error(`Disaster records without a total: ${place} ${period}`);
        const [from, to] = period.split("-");
        if (from === to)
          years.push({ year: Number(from), all, hazards: listed(kinds) });
        for (const [hazard, count] of kinds) {
          const sum = sums.get(hazard) ?? noDisasters();
          for (const k of Object.values(DISASTER_COUNT)) sum[k] += count[k];
          sums.set(hazard, sum);
        }
      }
      out.set(place, {
        label: `${keys[0].slice(0, 4)} to ${keys.at(-1)!.slice(-4)}`,
        years,
        total: sums.get("all")!,
        hazards: listed(sums),
      });
    }
    return out;
  }));

/** Every recorded death count, held from the generic accessors. */
export const disasterObservations = async (): Promise<Observation[]> =>
  (await table<Observation>("observations.parquet")).filter(
    (o) => o.indicator_id === DISASTER_INDICATOR,
  );

/** Null where the register has no record at all: six local governments. */
export async function disastersFor(placeId: string): Promise<Disasters | null> {
  return (await disasterRows()).get(placeId) ?? null;
}

/* ----------------------------------------------------------- rainfall */

export const RAINFALL_INDICATOR = "rainfall_annual";

export type Rainfall = {
  /** Complete calendar years, oldest first. */
  annual: { year: number; mm: number }[];
  /** June to September, complete seasons, oldest first. */
  monsoon: { year: number; mm: number }[];
  /** The 1989-2018 average of each month, January first. */
  months: number[];
  averageYear: number;
  averageMonsoon: number;
};

let rainfallIndex: Promise<Map<string, Rainfall>> | undefined;
const rainfallRows = () =>
  (rainfallIndex ??= table<Observation>("observations.parquet").then((rows) => {
    const out = new Map<string, Rainfall>();
    for (const o of rows) {
      if (o.dataset_id !== "wfp-rainfall-npl" || !o.place_id) continue;
      if (o.value_numeric == null)
        throw new Error(`Rainfall without a value: ${o.observation_id}`);
      const r = out.get(o.place_id) ?? {
        annual: [],
        monsoon: [],
        months: [],
        averageYear: 0,
        averageMonsoon: 0,
      };
      out.set(o.place_id, r);
      const year = Number(o.period_start.slice(0, 4));
      if (o.indicator_id === RAINFALL_INDICATOR)
        r.annual.push({ year, mm: o.value_numeric });
      else if (o.indicator_id === "rainfall_monsoon")
        r.monsoon.push({ year, mm: o.value_numeric });
      else if (o.indicator_id === "rainfall_normal")
        r.months[Number(o.dimension_key.split("=")[1]) - 1] = o.value_numeric;
    }
    for (const [id, r] of out) {
      // A missing month would lower the average every year is held against.
      if (r.months.length !== 12 || Object.keys(r.months).length !== 12)
        throw new Error(`Rainfall average short of twelve months: ${id}`);
      r.annual.sort((a, b) => a.year - b.year);
      r.monsoon.sort((a, b) => a.year - b.year);
      const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
      r.averageYear = sum(r.months);
      r.averageMonsoon = sum(r.months.slice(5, 9));
    }
    return out;
  }));

/** Every yearly rainfall total, held from the generic accessors. */
export const rainfallObservations = async (): Promise<Observation[]> =>
  (await table<Observation>("observations.parquet")).filter(
    (o) => o.indicator_id === RAINFALL_INDICATOR,
  );

/** Nepal, provinces and districts; null for a local government. */
export async function rainfallFor(placeId: string): Promise<Rainfall | null> {
  return (await rainfallRows()).get(placeId) ?? null;
}

/* -------------------------------------------------------- food prices */

export const FOOD_PRICE_INDICATOR = "retail_food_price";

/** Every monthly food price, held period types included. */
export const foodPriceObservations = async (): Promise<Observation[]> =>
  (await table<Observation>("observations.parquet")).filter(
    (o) => o.indicator_id === FOOD_PRICE_INDICATOR,
  );

/* ----------------------------------------------- national fiscal series */

export type FiscalPoint = {
  /** "FY 2081/82", from formatPeriod: never the calendar year. */
  label: string;
  periodStart: string;
  value: number;
  /** "actual", or "provisional" where the publisher flags it. */
  status: string;
  /** The dataset that published this figure, for its attribution. */
  datasetId: string;
};

export type FiscalSeries = {
  indicatorId: string;
  unitId: string;
  /** The series itself, oldest first: the row with no dimension, or with
   *  every dimension at its `all` member. */
  years: FiscalPoint[];
  latest: FiscalPoint;
  /** The members published beside it (CPI's food and non-food groups), each
   *  oldest first. Parts, shown beside the whole and never summed into it.
   *  Empty for most series. */
  parts: { memberId: string; name: string; years: FiscalPoint[] }[];
};

const isAggregateKey = (key: string) =>
  key === "none" || key.split("|").every((kv) => kv.endsWith("=all"));

let fiscalIndex: Promise<Map<string, Observation[]>> | undefined;
const fiscalRows = () =>
  (fiscalIndex ??= Promise.all([
    table<Observation>("observations.parquet"),
    fiscalSeriesIndicators(),
  ]).then(([rows, ids]) => {
    const byIndicator = new Map<string, Observation[]>();
    for (const o of rows) {
      if (!ids.has(o.indicator_id) || o.value_numeric == null) continue;
      if (o.period_type !== "fiscal_year") continue;
      const list = byIndicator.get(o.indicator_id) ?? [];
      list.push(o);
      byIndicator.set(o.indicator_id, list);
    }
    return byIndicator;
  }));

/*
  One national fiscal-year series (see nationalFiscalSeries), labelled and
  ordered for a page. Null for any indicator that is not one, so a caller
  cannot use it to bring a held figure onto a generic page.

  There is no fallback when the series has no aggregate row: a CPI without its
  overall group returns null rather than promoting food prices to the
  headline, the trap pickAggregate fell into with parties.
*/
/** Every national fiscal-series observation, held period types included. */
export const fiscalObservations = async (): Promise<Observation[]> =>
  [...(await fiscalRows()).values()].flat();

/**
 * Every observation observations() holds back that still reaches a page: those
 * of indicators with a view of their own, and the national fiscal series. For
 * lists and coverage, which must count what a reader can open. A new dataset
 * is in here as soon as its site.json says `ownView`.
 */
export const heldObservations = async (): Promise<Observation[]> => [
  ...(await table<Observation>("observations.parquet")).filter(
    (o) =>
      OWN_VIEW_INDICATORS.has(o.indicator_id) &&
      (isHeld(o) || HELD_DATASETS.has(o.dataset_id)),
  ),
  ...(await fiscalObservations()),
];

export async function fiscalSeriesFor(
  indicatorId: string,
): Promise<FiscalSeries | null> {
  const rows = (await fiscalRows()).get(indicatorId);
  if (!rows?.length) return null;
  const point = (o: Observation): FiscalPoint => ({
    label: formatPeriod(o),
    periodStart: o.period_start,
    value: o.value_numeric!,
    status: o.status,
    datasetId: o.dataset_id,
  });
  const byStart = (a: Observation, b: Observation) =>
    a.period_start.localeCompare(b.period_start);
  const years = rows
    .filter((o) => isAggregateKey(o.dimension_key))
    .sort(byStart)
    .map(point);
  if (!years.length) return null;

  const names = new Map(
    (await dimensionMembers()).map((m) => [
      `${m.dimension_id}=${m.member_id}`,
      m.name_en,
    ]),
  );
  const parts = new Map<string, Observation[]>();
  for (const o of rows) {
    if (isAggregateKey(o.dimension_key) || o.dimension_key.includes("|")) continue;
    const list = parts.get(o.dimension_key) ?? [];
    list.push(o);
    parts.set(o.dimension_key, list);
  }
  return {
    indicatorId,
    unitId: rows[0].unit_id,
    years,
    latest: years.at(-1)!,
    parts: [...parts].map(([key, list]) => ({
      memberId: key.split("=")[1],
      name: names.get(key) ?? key.split("=")[1],
      years: list.sort(byStart).map(point),
    })),
  };
}

export type TradeSplit = {
  /** India, China and other countries, each with every year, oldest first. */
  partners: { memberId: string; name: string; years: FiscalPoint[] }[];
  /** The newest year's kinds of goods, largest first, over all partners and
   *  with each. Null where the source does not split it. */
  goods: {
    memberId: string;
    name: string;
    value: number;
    byPartner: { memberId: string; value: number | null }[];
  }[];
  latest: FiscalPoint;
};

/*
  What a merchandise trade series is made of: partners in every year, and
  kinds of goods in the newest. Null for an indicator without partners.

  Goods are read for the newest year only, and must add up to that year's
  total. A missing kind of goods would otherwise read as one Nepal does not
  trade.
*/
export async function tradeSplitFor(indicatorId: string): Promise<TradeSplit | null> {
  const [series, byIndicator, members] = await Promise.all([
    fiscalSeriesFor(indicatorId),
    fiscalRows(),
    dimensionMembers(),
  ]);
  const rows = byIndicator.get(indicatorId);
  if (!series || !rows) return null;
  const latest = series.latest;
  const cells = new Map(
    rows.map((o) => {
      const at = Object.fromEntries(
        o.dimension_key.split("|").map((kv) => kv.split("=")),
      );
      return [`${o.period_start}/${at.trade_partner}/${at.goods_group ?? "all"}`, o];
    }),
  );
  const cell = (start: string, partner: string, goods: string) =>
    cells.get(`${start}/${partner}/${goods}`);
  const inOrder = (dimension: string) =>
    members
      .filter((m) => m.dimension_id === dimension && m.member_id !== "all")
      .sort((a, b) => a.sort_order - b.sort_order);

  const partners = inOrder("trade_partner").map((m) => ({
    memberId: m.member_id,
    name: m.name_en,
    years: series.years.flatMap((y) => {
      const o = cell(y.periodStart, m.member_id, "all");
      return o ? [{ ...y, value: o.value_numeric! }] : [];
    }),
  }));
  if (partners.every((p) => p.years.length === 0)) return null;
  if (partners.some((p) => p.years.length !== series.years.length))
    throw new Error(`${indicatorId}: a trade partner is missing a year`);

  const goods = inOrder("goods_group")
    .flatMap((m) => {
      const o = cell(latest.periodStart, "all", m.member_id);
      if (!o) return [];
      return [
        {
          memberId: m.member_id,
          name: m.name_en,
          value: o.value_numeric!,
          byPartner: partners.map((p) => ({
            memberId: p.memberId,
            value:
              cell(latest.periodStart, p.memberId, m.member_id)?.value_numeric ?? null,
          })),
        },
      ];
    })
    .sort((a, b) => b.value - a.value);
  const sum = goods.reduce((n, g) => n + g.value, 0);
  // Rs 1 million, the rounding NRB's own totals carry.
  if (goods.length && Math.abs(sum - latest.value) > 1e6)
    throw new Error(`${indicatorId}: goods do not add up to ${latest.label}`);
  return { partners, goods, latest };
}

/** Rupees as the English pages write them, "Rs", where the unit's own
 *  symbol is in Nepali script. Every other unit is returned as it is. */
export function englishUnit(unit: Unit | undefined): Unit | undefined {
  return unit && unit.unit_id.startsWith("npr_") ? { ...unit, symbol: "Rs " } : unit;
}

/*
  People living in households at the 2021 census, for any place: the 753
  local governments' own counts, summed up the hierarchy.

  The denominator for spending per person. Not the census total: a district's
  total also counts its institutional population (barracks, hostels, prisons,
  hospitals: 239,098 nationally), who belong to no local government, so
  dividing local governments' spending by it would mix two populations. Summed
  from the local units, Nepal's figure is 28,925,480 -- by construction, not by
  a second source agreeing.
*/
const HOUSEHOLD_POPULATION = "residence_type=household|sex=all";
let householdIndex: Promise<Map<string, number>> | undefined;
export const householdPopulation = async (placeId: string): Promise<number | null> =>
  (
    await (householdIndex ??= Promise.all([observations(), places()]).then(
      ([obs, all]) => {
        const byId = new Map(all.map((p) => [p.place_id, p]));
        const sums = new Map<string, number>();
        for (const o of obs) {
          if (
            o.indicator_id !== "population" ||
            o.status !== "actual" ||
            o.dimension_key !== HOUSEHOLD_POPULATION ||
            o.value_numeric == null ||
            !o.place_id
          )
            continue;
          for (
            let p = byId.get(o.place_id);
            p;
            p = p.parent_place_id ? byId.get(p.parent_place_id) : undefined
          )
            sums.set(p.place_id, (sums.get(p.place_id) ?? 0) + o.value_numeric);
        }
        return sums;
      },
    ))
  ).get(placeId) ?? null;

/*
  How a district-level census count reconciles with its local governments.

  NSO counts people living in institutions (barracks, hostels, prisons,
  hospitals) at district level only, as a separate row. So a district's
  total is its local governments' household population plus that row, and a
  district ranking is not the sum of the local figures beneath it. This says
  so from the data: every number is read here, none is written in the UI,
  and `unexplained` is whatever the identity leaves over -- zero when the
  source's own accounting holds, and a flag on the page when it does not.
*/
export type ResidenceReconciliation = {
  /** The census total for the place, all residence types. */
  total: number;
  /** People living in institutions, summed over the place's districts. */
  institutional: number;
  /** People living in households, summed over the place's local governments. */
  localSum: number;
  /** How many local governments that sum covers. */
  localCount: number;
  /** total - institutional - localSum. Zero when the source reconciles. */
  unexplained: number;
  period: number;
  datasetId: string;
};

const INSTITUTIONAL_POPULATION = "residence_type=institutional|sex=all";
const ALL_RESIDENCE_POPULATION = "residence_type=all|sex=all";
let institutionalIndex: Promise<Map<string, number>> | undefined;
const institutionalPopulation = async (placeId: string): Promise<number> =>
  (
    await (institutionalIndex ??= Promise.all([observations(), places()]).then(
      ([obs, all]) => {
        const byId = new Map(all.map((p) => [p.place_id, p]));
        const sums = new Map<string, number>();
        for (const o of obs) {
          if (
            o.indicator_id !== "population" ||
            o.status !== "actual" ||
            o.dimension_key !== INSTITUTIONAL_POPULATION ||
            o.value_numeric == null ||
            !o.place_id
          )
            continue;
          for (
            let p = byId.get(o.place_id);
            p;
            p = p.parent_place_id ? byId.get(p.parent_place_id) : undefined
          )
            sums.set(p.place_id, (sums.get(p.place_id) ?? 0) + o.value_numeric);
        }
        return sums;
      },
    ))
  ).get(placeId) ?? 0;

/** The reconciliation for a district, province or Nepal; null for a local
    government (it has no institutional row) or where the census total is
    not published. */
export async function residenceReconciliation(
  placeId: string,
): Promise<ResidenceReconciliation | null> {
  const [obs, all] = await Promise.all([observations(), places()]);
  const place = all.find((p) => p.place_id === placeId);
  if (!place || !["country", "province", "district"].includes(place.place_type))
    return null;
  const totalRow = numericAt(obs, placeId, "population").find(
    (o) => o.status === "actual" && o.dimension_key === ALL_RESIDENCE_POPULATION,
  );
  if (!totalRow || totalRow.value_numeric == null) return null;
  const localSum = (await householdPopulation(placeId)) ?? 0;
  const institutional = await institutionalPopulation(placeId);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const under = (p: Place): boolean => {
    for (let c: Place | undefined = p; c;) {
      if (c.place_id === placeId) return true;
      c = c.parent_place_id ? byId.get(c.parent_place_id) : undefined;
    }
    return false;
  };
  const localCount = all.filter(
    (p) => LOCAL_UNIT_PLACE_TYPES.has(p.place_type) && under(p),
  ).length;
  return {
    total: totalRow.value_numeric,
    institutional,
    localSum,
    localCount,
    unexplained: totalRow.value_numeric - institutional - localSum,
    period: Number(totalRow.period_start.slice(0, 4)),
    datasetId: totalRow.dataset_id,
  };
}

const LOCAL_UNIT_PLACE_TYPES: ReadonlySet<string> = new Set([
  "metropolitan",
  "sub_metropolitan",
  "municipality",
  "rural_municipality",
]);

let displayShapes: Promise<PlaceBoundary[]> | undefined;
export const boundaries = () =>
  (displayShapes ??= table<PlaceBoundary>("place_boundaries.parquet").then(
    displayBoundaries,
  ));

/** Boundary geometry for one admin level, joined to values for an indicator. */
export async function mapFor(
  indicatorId: string,
  placeType: string,
): Promise<{
  period: number;
  unit: Unit | undefined;
  features: {
    placeId: string;
    name: string;
    nameNe: string | null;
    slug: string;
    href: string;
    geometryGeoJson: string;
    value: number | null;
    /** Parent place. The reference map groups districts by province with it. */
    parentPlaceId: string | null;
  }[];
}> {
  const [geo, cmp, all] = await Promise.all([
    boundaries(),
    comparisonFor(indicatorId, placeType),
    places(),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const valueOf = new Map(cmp.rows.map((r) => [r.place.place_id, r.value]));

  const features = geo
    .filter((g) => g.place_type === placeType)
    .map((g) => {
      const place = byId.get(g.place_id);
      const parent = place?.parent_place_id
        ? byId.get(place.parent_place_id)
        : undefined;
      // Province pages live at /np/<slug>/, districts at /np/<province>/<slug>/.
      const href =
        placeType === "province"
          ? `/np/${g.slug}/`
          : parent
            ? `/np/${parent.slug}/${g.slug}/`
            : `/np/${g.slug}/`;
      return {
        placeId: g.place_id,
        name: g.name_en,
        nameNe: g.name_ne,
        slug: g.slug,
        href,
        geometryGeoJson: g.geometry_geojson,
        value: valueOf.get(g.place_id) ?? null,
        parentPlaceId: place?.parent_place_id ?? null,
      };
    })
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  return { period: cmp.period, unit: cmp.unit, features };
}

/** Topics that actually hold data. A planned topic must not render as populated. */
export async function liveTopics(): Promise<Topic[]> {
  return (await topics()).filter((t) => t.status === "live" && t.observation_count > 0);
}

export async function topicBySlug(slug: string): Promise<Topic | undefined> {
  return (await topics()).find((t) => t.slug === slug);
}

export async function indicatorsOfTopic(topicId: string): Promise<Indicator[]> {
  return (await indicators())
    .filter((i) => i.topic_id === topicId)
    .sort((a, b) => a.name_en.localeCompare(b.name_en));
}

/** Slug for an indicator page. Derived, not stored, so it cannot drift. */
export function indicatorSlug(indicatorId: string): string {
  return indicatorId.replace(/_/g, "-");
}

export async function indicatorBySlug(slug: string): Promise<Indicator | undefined> {
  return (await indicators()).find((i) => indicatorSlug(i.indicator_id) === slug);
}

/**
 * One indicator across every place that reports it, for the latest period.
 *
 * This is the shape a geographic comparison needs: ranked values with names
 * attached. Returns the period so the caller can label it rather than guess.
 */
export async function comparisonFor(
  indicatorId: string,
  placeType: string,
): Promise<{
  period: number;
  unit: Unit | undefined;
  rows: { place: Place; value: number }[];
  /** The datasets the compared rows came from, for attribution. */
  datasetIds: string[];
}> {
  const [obs, all, us, inds] = await Promise.all([
    observations(),
    places(),
    units(),
    indicators(),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const indicator = inds.find((i) => i.indicator_id === indicatorId);

  const relevant = numericOf(obs, indicatorId).filter(
    (o) => o.place_id !== null && byId.get(o.place_id)?.place_type === placeType,
  );
  if (!relevant.length) {
    return { period: 0, unit: undefined, rows: [], datasetIds: [] };
  }

  /*
    One aggregate row per place, choosing the enumeration over the projection.

    Two earlier versions of this were wrong in different ways. Filtering on a
    literal dimension key made every census figure invisible, because local
    governments publish population as `residence_type=household|sex=all` and no
    hardcoded key matched. Then taking the latest period ranked districts on
    modelled 2023 figures while the 2021 count sat unused, so a map and the
    profile beside it disagreed.
  */
  const perPlace = new Map<string, typeof relevant>();
  for (const o of relevant) {
    perPlace.set(o.place_id!, [...(perPlace.get(o.place_id!) ?? []), o]);
  }
  const picked = [...perPlace.entries()].map(([placeId, rowsForPlace]) => ({
    place: byId.get(placeId)!,
    row: pickHeadline(rowsForPlace),
  }));
  // The period is whatever the places agree on; comparing a 2021 count with a
  // 2023 projection across places would be worse than either.
  const period = picked.length
    ? Math.max(
        ...picked
          .map((p) => (p.row ? Number(p.row.period_start.slice(0, 4)) : 0))
          .filter((y) => y > 0),
      )
    : 0;
  const chosen = picked.filter(
    (p) => p.row && Number(p.row.period_start.slice(0, 4)) === period,
  );
  const rows = chosen
    .map((p) => ({
      place: p.place,
      value: p.row!.value_numeric ?? null,
    }))
    .filter(
      (r): r is { place: Place; value: number } => Boolean(r.place) && r.value !== null,
    )
    .sort((a, b) => b.value - a.value);

  return {
    period,
    unit: us.find((u) => u.unit_id === indicator?.default_unit_id),
    rows,
    datasetIds: [...new Set(chosen.map((p) => p.row!.dataset_id))].sort(),
  };
}

let _manifest: Manifest | null = null;
export function manifest(): Manifest {
  if (_manifest) return _manifest;
  const full = path.join(DIST, "manifest.json");
  if (!fs.existsSync(full)) throw new Error("Missing manifest.json in publish/dist.");
  return (_manifest = JSON.parse(fs.readFileSync(full, "utf8")) as Manifest);
}

/* ------------------------------------------------------------------ places */

export async function country(): Promise<Place | undefined> {
  return (await places()).find((p) => p.place_type === "country");
}

export async function provinces(): Promise<Place[]> {
  return (await places())
    .filter((p) => p.place_type === "province")
    .sort((a, b) => a.name_en.localeCompare(b.name_en));
}

export async function childrenOf(placeId: string, type?: string): Promise<Place[]> {
  return (await places())
    .filter((p) => p.parent_place_id === placeId && (!type || p.place_type === type))
    .sort((a, b) => a.name_en.localeCompare(b.name_en));
}

export async function districtsOf(provinceId: string): Promise<Place[]> {
  return childrenOf(provinceId, "district");
}

/**
 * The administrative hierarchy: country, province, district, local unit.
 *
 * `places()` holds more than that. House constituencies and protected areas
 * carry a district as their parent too, so "everything whose parent is this
 * district" is not the district's local governments. Rupandehi has 16; the
 * unfiltered list had 22, adding its five constituencies and the protected
 * area at Lumbini, and every district and local page shipped it -- headed
 * "one of 22 local governments" and linking to 183 pages that do not exist.
 * Filter a child or peer list through this before treating it as a level.
 */
export const SPINE_TYPES: ReadonlySet<string> = new Set([
  "country",
  "province",
  "district",
  "metropolitan",
  "sub_metropolitan",
  "municipality",
  "rural_municipality",
]);
export const onSpine = (p: Place): boolean => SPINE_TYPES.has(p.place_type);

/** Local units under a district: the four municipality types, not protected areas. */
export async function localUnitsOf(districtId: string): Promise<Place[]> {
  const LOCAL = new Set([
    "metropolitan",
    "sub_metropolitan",
    "municipality",
    "rural_municipality",
  ]);
  return (await places())
    .filter((p) => p.parent_place_id === districtId && LOCAL.has(p.place_type))
    .sort((a, b) => a.name_en.localeCompare(b.name_en));
}

export async function placeBySlug(
  type: string | string[],
  slug: string,
  parentPlaceId?: string,
): Promise<Place | undefined> {
  const types = new Set(Array.isArray(type) ? type : [type]);
  return (await places()).find(
    (p) =>
      types.has(p.place_type) &&
      p.slug === slug &&
      (parentPlaceId === undefined || p.parent_place_id === parentPlaceId),
  );
}

/* ------------------------------------------------------------ observations */

export type PopulationSummary = {
  period: number;
  status: string;
  /** The dataset the headline count came from: NSO's census, not UNFPA's
      projection, wherever the census exists. Attribution follows this. */
  datasetId: string;
  total: number;
  female: number;
  male: number;
  femaleShare: number | null;
  density: number | null;
  workingAgeShare: number | null;
  bands: { band: string; female: number; male: number }[];
  /** Reference period of the age bands, which may differ from the headline. */
  bandPeriod: number | null;
  /** A later modelled figure, where the publisher offers one. */
  laterEstimate: {
    value: number;
    period: number;
    status: string;
    datasetId: string;
  } | null;
};

export async function populationOf(place: Place): Promise<PopulationSummary | null> {
  const rows = numericAt(await observations(), place.place_id, "population");
  if (!rows.length) return null;

  // The enumeration leads. For provinces and districts that is the 2021 census
  // rather than the 2023 projection, which is what a reader means by "the
  // population of Kathmandu".
  const headline = pickHeadline(rows);
  if (!headline) return null;
  const period = Number(headline.period_start.slice(0, 4));
  const sameRun = rows.filter(
    (r) =>
      r.status === headline.status &&
      r.dataset_id === headline.dataset_id &&
      r.period_start.slice(0, 4) === String(period),
  );

  const total = headline.value_numeric ?? 0;
  const female = pickMember(sameRun, "sex", "female")?.value_numeric ?? 0;
  const male = pickMember(sameRun, "sex", "male")?.value_numeric ?? 0;

  // Keep the pyramid on the headline census vintage, including for local
  // governments. A later projection is shown separately above the chart.
  const bandRows = sameRun.filter((r) => {
    const band = r.dimension_key
      .split("|")
      .find((part) => part.startsWith("age_band="));
    return band !== undefined && band !== "age_band=all";
  });
  const bandPeriod = bandRows.length ? period : null;
  /*
    Match by dimension members, not by the whole key. The projection's band
    rows carry sex and age_band alone; the census's also carry residence_type
    (household for a local unit, all above it -- the same accounting the
    Indv01 rows state). An exact-key match silently returned 0 for every
    census band, which is the quiet kind of wrong; within one source's rows
    for one place and period, (sex, age_band) identifies a row uniquely.
  */
  const at = (sex: string, band: string) =>
    bandRows.find((r) => {
      const parts = new Set(r.dimension_key.split("|"));
      return parts.has(`sex=${sex}`) && parts.has(`age_band=${band}`);
    })?.value_numeric ?? 0;
  const bands = bandRows.length
    ? AGE_BANDS.map((band) => ({
        band,
        female: at("female", band),
        male: at("male", band),
      }))
    : [];

  const WORKING = new Set(AGE_BANDS.slice(3, 13)); // 15-19 .. 60-64
  const bandTotal = bands.reduce((sum, b) => sum + b.female + b.male, 0);
  const workingAge = bands
    .filter((b) => WORKING.has(b.band))
    .reduce((sum, b) => sum + b.female + b.male, 0);

  // The later modelled figure, where one exists. Shown as context, never as the
  // headline, and never mixed with the census in a derived ratio.
  const later = pickLaterEstimate(rows, headline);

  return {
    period,
    // Surfacing this is not cosmetic: presenting a projection as a census count
    // is the error that destroys trust in a statistics site.
    status: headline.status,
    datasetId: headline.dataset_id,
    total,
    female,
    male,
    femaleShare: total > 0 ? female / total : null,
    density: place.area_sqkm ? total / place.area_sqkm : null,
    workingAgeShare: bandTotal > 0 ? workingAge / bandTotal : null,
    bands,
    bandPeriod,
    laterEstimate:
      later && later.value_numeric !== null
        ? {
            value: later.value_numeric,
            period: Number(later.period_start.slice(0, 4)),
            status: later.status,
            datasetId: later.dataset_id,
          }
        : null,
  };
}

export type SeriesPoint = {
  year: number;
  value: number;
  status: string;
  /** The dataset this point came from. Set by seriesFor; optional because
      charts build points of their own. */
  datasetId?: string;
};

export type IndicatorSeries = {
  indicator: Indicator;
  unit: Unit | undefined;
  points: SeriesPoint[];
  latest: SeriesPoint | undefined;
};

/**
 * Annual time series for a place, for indicators with no dimensional breakdown.
 *
 * This path exists because of the World Bank data: a national series with no
 * geography below country, no dimensions, and units that include currency. The
 * previous schema could not express it, and the fact that it needs no special
 * handling here is the point of the redesign.
 */
export async function seriesFor(place: Place): Promise<IndicatorSeries[]> {
  const [obs, inds, us] = await Promise.all([observations(), indicators(), units()]);
  const byId = new Map(inds.map((i) => [i.indicator_id, i]));
  const unitById = new Map(us.map((u) => [u.unit_id, u]));

  const scalar = numericAt(obs, place.place_id).filter(
    (o) => o.dimension_key === "none",
  );

  const grouped = new Map<string, SeriesPoint[]>();
  for (const o of scalar) {
    const year = Number(o.period_start.slice(0, 4));
    const list = grouped.get(o.indicator_id) ?? [];
    list.push({
      year,
      value: o.value_numeric!,
      status: o.status,
      datasetId: o.dataset_id,
    });
    grouped.set(o.indicator_id, list);
  }

  return [...grouped.entries()]
    .map(([indicatorId, points]) => {
      points.sort((a, b) => a.year - b.year);
      const indicator = byId.get(indicatorId)!;
      return {
        indicator,
        unit: unitById.get(indicator?.default_unit_id),
        points,
        latest: points[points.length - 1],
      };
    })
    .filter((s) => s.indicator)
    .sort((a, b) => a.indicator.name_en.localeCompare(b.indicator.name_en));
}

/* --------------------------------------------------------------- formatting */

/*
  Formatting lives in lib/format.ts, not here.

  This module imports node:fs and hyparquet at the top level, so anything that
  imports it is server-only. The formatters are pure and the interactive map is a
  client component, so they had to move somewhere a browser bundle can reach.
  Re-exported here so existing server-side callers are unaffected.
*/
export {
  AGE_BANDS,
  asPercentValue,
  dimensionKey,
  formatChange,
  formatCompact,
  formatNumber,
  formatPercent,
  formatWithUnit,
  pickAggregate,
  pickHeadline,
  pickLaterEstimate,
  pickMember,
  statusLabel,
} from "./format";

export function tablesFor(names: string[]): PublishedTable[] {
  const wanted = new Set(names);
  return manifest().tables.filter((t) => wanted.has(t.table));
}

/**
 * The source datasets behind a set of published tables.
 *
 * `observations` holds every source's figures, so citing that table whole put
 * all of them on every page: the literacy page credited UNFPA, the Election
 * Commission and the World Bank for a census figure. Pass `observedFrom` --
 * from `datasetsOf` -- to cite only the datasets the page's figures came from.
 * Every other table is cited as published.
 */
export function sourcesFor(
  tables: PublishedTable[],
  observedFrom?: Iterable<string>,
): SourceDataset[] {
  const observed = observedFrom ? new Set(observedFrom) : null;
  const ids = new Set(
    tables.flatMap((t) =>
      t.table === "observations" && observed
        ? t.sources.filter((id) => observed.has(id))
        : t.sources,
    ),
  );
  return manifest().sources.filter((s) => ids.has(s.dataset_id));
}

/**
 * Datasets that published figures for any of these indicators. Reads every
 * observation, held ones included: a held figure still reaches the page that
 * asks this (through budgetFor), and its publisher must be cited there.
 */
export async function datasetsOf(indicatorIds: Iterable<string>): Promise<string[]> {
  const wanted = new Set(indicatorIds);
  const ids = new Set<string>();
  for (const o of await table<Observation>("observations.parquet")) {
    // The population projection is on no page. Rainfall is, through rainfallFor.
    const drawn =
      !HELD_DATASETS.has(o.dataset_id) || OWN_VIEW_INDICATORS.has(o.indicator_id);
    if (wanted.has(o.indicator_id) && drawn) ids.add(o.dataset_id);
  }
  return [...ids];
}

/**
 * The source dataset that produced a figure, from the dataset id the figure's
 * own observation carries. Null when the id is missing or names no source in
 * the manifest: a caller shows an honest "attribution unavailable" rather
 * than borrowing another source's name. Looked up by id, so the order of
 * `manifest().sources` cannot change the answer.
 */
export function producerOf(datasetId: string | null | undefined): SourceDataset | null {
  if (!datasetId) return null;
  return manifest().sources.find((s) => s.dataset_id === datasetId) ?? null;
}

export type Licence = {
  licence_id: string;
  name: string;
  /** Set only for a real licence grant; null where the publisher offers none. */
  spdx_id: string | null;
  url: string | null;
  share_alike: boolean;
  attribution_required: boolean;
};

export const licences = () => table<Licence>("licences.parquet");

/* ------------------------------------------------------------ update log */

export type HistoryRow = {
  observation_id: string;
  revision: number;
  dataset_id: string;
  indicator_id: string;
  // Present in the parquet from the first export; declared late, when the
  // sitemap became the first caller that needed to know which page a revision
  // belongs to.
  place_id: string | null;
  period_start: string;
  first_seen_at: string;
  superseded_at: string | null;
  is_current: boolean;
};

export type DatasetUpdate = {
  source: SourceDataset;
  /** Observations currently published from this dataset. */
  current: number;
  /** Values this dataset has revised since first publication. */
  revised: number;
  /** When DataNepal last saw a new or changed value from it. */
  lastChange: string;
};

/**
 * What changed, when, per source dataset.
 *
 * Derived from the committed revision history rather than from a hand-kept
 * changelog, so it cannot drift from the data. On a first publication run every
 * dataset reports zero revisions — that is the true answer, and it becomes a
 * real change log on the second run with no redesign needed.
 *
 * `lastChange` is the most recent date on which a value from this dataset was
 * first seen or superseded. That is a stronger freshness signal than the
 * retrieval date: re-fetching an unchanged file does not make the data newer.
 */
export async function updateLog(): Promise<{
  generated: string;
  datasets: DatasetUpdate[];
  totalCurrent: number;
  totalRevised: number;
}> {
  const m = manifest();
  // Filename comes from the manifest so it cannot drift from the export.
  const rows = m.history
    ? await table<HistoryRow>(m.history.parquet)
    : ([] as HistoryRow[]);

  const datasets = m.sources
    .map((source) => {
      const mine = rows.filter((r) => r.dataset_id === source.dataset_id);
      if (!mine.length) return null;
      const dates = [
        ...mine.map((r) => r.first_seen_at),
        ...mine.map((r) => r.superseded_at).filter((d): d is string => !!d),
      ].sort();
      return {
        source,
        current: mine.filter((r) => r.is_current).length,
        revised: mine.filter((r) => r.superseded_at !== null).length,
        lastChange: dates.at(-1)!,
      };
    })
    .filter((d): d is DatasetUpdate => d !== null)
    .sort((a, b) => b.lastChange.localeCompare(a.lastChange) || b.current - a.current);

  return {
    generated: m.generated_at.slice(0, 10),
    datasets,
    totalCurrent: rows.filter((r) => r.is_current).length,
    totalRevised: rows.filter((r) => r.superseded_at !== null).length,
  };
}

/* -------------------------------------------------------- data freshness */

export type Freshness = {
  /** Latest data change for each place, rolled up through its descendants. */
  byPlace: Map<string, string>;
  /** Latest data change for each indicator. */
  byIndicator: Map<string, string>;
  /** The most recent change anywhere, as an ISO date. */
  latest: string;
};

/**
 * When the data behind each page last actually changed.
 *
 * Written for the sitemap, where the alternative is the usual one: stamp every
 * URL with the build time. That is a claim that all 890 pages changed, made
 * afresh on every deploy, and it is false on almost all of them -- a typo fix
 * in the footer does not make Humla's census figures newer. Crawlers that
 * notice a `lastmod` is unreliable stop reading it, so an over-eager one costs
 * the signal rather than buying attention.
 *
 * The honest source is the revision history, which already records when each
 * observation was first seen and when it was superseded. A page's date is the
 * most recent change among the observations it renders.
 *
 * It rolls up, because a place page is not only about that place: a district
 * ranks its local governments, so a change in one of them changes the district
 * page. Nepal therefore inherits the maximum over everything, which is right --
 * its page shows national rankings.
 *
 * What this deliberately does not capture is a template change. Rewriting a
 * component changes every page without changing a single value, and no
 * published table knows that happened. The alternatives were to read git
 * history at build time -- which behaves differently on Cloudflare's shallow
 * clone than it does here, and would be discovered only in production -- or to
 * go back to stamping the build time. Reporting data freshness and saying so is
 * better than either.
 */
export async function freshness(): Promise<Freshness> {
  const m = manifest();
  const rows = m.history
    ? await table<HistoryRow>(m.history.parquet)
    : ([] as HistoryRow[]);
  const exportDate = m.generated_at.slice(0, 10);

  // A replacement value carries its own first_seen_at, so the maximum over
  // first_seen_at catches ordinary revisions. superseded_at matters for the
  // case it misses: a value withdrawn and not replaced.
  const changedAt = (r: HistoryRow): string =>
    r.superseded_at && r.superseded_at > r.first_seen_at
      ? r.superseded_at
      : r.first_seen_at;

  const bump = (into: Map<string, string>, key: string, date: string) => {
    const seen = into.get(key);
    if (!seen || date > seen) into.set(key, date);
  };

  const direct = new Map<string, string>();
  const byIndicator = new Map<string, string>();
  let latest = "";
  for (const r of rows) {
    const date = changedAt(r);
    if (date > latest) latest = date;
    if (r.place_id) bump(direct, r.place_id, date);
    if (r.indicator_id) bump(byIndicator, r.indicator_id, date);
  }

  // Roll each place's date up its ancestry. allPlaces, not places: a historical
  // district has no page, but it is some province's child, and the date on
  // which its figures were withdrawn is a real change to that province's page.
  const all = await allPlaces();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const byPlace = new Map(direct);
  for (const [placeId, date] of direct) {
    let cursor = byId.get(placeId);
    const guard = new Set<string>([placeId]);
    while (cursor?.parent_place_id && !guard.has(cursor.parent_place_id)) {
      guard.add(cursor.parent_place_id);
      bump(byPlace, cursor.parent_place_id, date);
      cursor = byId.get(cursor.parent_place_id);
    }
  }

  // An export with no history yet is the first publication run. Its data is as
  // new as the export, which is exactly what the export date says.
  return { byPlace, byIndicator, latest: latest || exportDate };
}

/* --------------------------------------------------- local-unit geometry */

export type LocalUnitShape = {
  placeId: string;
  name: string;
  nameNe: string | null;
  placeType: string;
  geometryGeoJson: string;
};

/**
 * Boundary geometry for the local units of one district, plus the district's
 * own outline.
 *
 * Local units are the finest geography DataNepal holds and the level almost
 * nobody publishes statistics for -- the population source stops at district.
 * So this exists to answer "what is in this district and where", not "how much",
 * which is why the district page draws it as a reference map rather than a
 * choropleth. Shading a map by data we do not have would be worse than not
 * drawing it.
 *
 * The join is on place_id, which works because COD admin level 3 carries
 * `adm3_pcode` and the spine keys on P-codes. No crosswalk, no name matching.
 */
export async function localUnitMapFor(districtPlaceId: string): Promise<{
  units: LocalUnitShape[];
  outline: string | null;
}> {
  const geo = await boundaries();
  const byId = new Map(geo.map((g) => [g.place_id, g]));

  const units = geo
    .filter((g) => g.parent_place_id === districtPlaceId && g.admin_level === 3)
    .filter((g) => g.place_type !== "protected_area")
    .map((g) => ({
      placeId: g.place_id,
      name: g.name_en,
      nameNe: g.name_ne,
      placeType: g.place_type,
      geometryGeoJson: g.geometry_geojson,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    units,
    outline: byId.get(districtPlaceId)?.geometry_geojson ?? null,
  };
}

/**
 * How a local-unit type is appended to a name when one has to be
 * distinguished from an ancestor of the same name. Spelled out rather than
 * derived, because "Metropolitan" is not a suffix anyone writes after a place
 * name and "Rural Municipality" is.
 */
const LOCAL_UNIT_TYPE_SUFFIX: Record<string, string> = {
  metropolitan: " Metropolitan City",
  sub_metropolitan: " Sub-Metropolitan City",
  municipality: " Municipality",
  rural_municipality: " Rural Municipality",
};

/** Display order and labels for local-unit types, coarsest first. */
export const LOCAL_UNIT_TYPES = [
  { type: "metropolitan", label: "Metropolitan city" },
  { type: "sub_metropolitan", label: "Sub-metropolitan city" },
  { type: "municipality", label: "Municipality" },
  { type: "rural_municipality", label: "Rural municipality" },
] as const;

/* ------------------------------------------------------- place profiles */

export type ProfileMetric = {
  indicatorId: string;
  name: string;
  nameNe: string | null;
  definition: string | null;
  value: number;
  unit: Unit | undefined;
  period: number;
  periodType: string;
  status: string;
  datasetId: string;
  isAdditive: boolean;
  /** The same measure split by sex, where the source publishes it. */
  bySex: { sex: string; value: number }[];
  /**
   * A later modelled figure for the same measure, where one exists.
   *
   * Shown as context beside the enumeration, never in its place. A district has
   * both a 2021 census count and a 2023 UNFPA projection; a reader deserves the
   * count as the answer and the projection as the update.
   */
  laterEstimate: { value: number; period: number; status: string } | null;
};

export type ProfileTopic = {
  topic: Topic;
  metrics: ProfileMetric[];
};

function memberOf(dimensionKey: string, dimension: string): string | null {
  if (dimensionKey === "none") return null;
  const hit = dimensionKey.split("|").find((p) => p.startsWith(`${dimension}=`));
  return hit ? hit.slice(dimension.length + 1) : null;
}

/**
 * Every published measure for one place, grouped by topic.
 *
 * This is the whole point of the canonical observation model, and the reason a
 * place page needs no per-dataset code. It reads observations, not sources: add
 * a domain to the warehouse and it appears here, on every place that has it, in
 * its own topic section. Nothing below knows that population comes from a census
 * Excel file and literacy from a different sheet of the same workbook.
 *
 * For each indicator it takes the latest period, then the least specific
 * dimension combination available — the aggregate — and carries the sex split
 * alongside where the source publishes one.
 */
export async function placeProfile(place: Place): Promise<ProfileTopic[]> {
  const [obs, inds, us, ts] = await Promise.all([
    observations(),
    indicators(),
    units(),
    topics(),
  ]);

  const mine = numericAt(obs, place.place_id);
  if (!mine.length) return [];

  const indicatorById = new Map(inds.map((i) => [i.indicator_id, i]));
  const unitById = new Map(us.map((u) => [u.unit_id, u]));
  const topicById = new Map(ts.map((t) => [t.topic_id, t]));

  const byIndicator = new Map<string, Observation[]>();
  for (const o of mine) {
    byIndicator.set(o.indicator_id, [...(byIndicator.get(o.indicator_id) ?? []), o]);
  }

  const metrics: (ProfileMetric & { topicId: string; sortOrder: number })[] = [];

  for (const [indicatorId, rows] of byIndicator) {
    const indicator = indicatorById.get(indicatorId);
    if (!indicator) continue;
    const topic = topicById.get(indicator.topic_id);
    if (!topic) continue;

    // Enumeration before projection, then latest. The census is the answer;
    // a projection for a later date is context.
    const headline = pickHeadline(rows);
    if (!headline || headline.value_numeric === null) continue;
    const latest = Number(headline.period_start.slice(0, 4));
    const current = rows.filter(
      (r) => r.status === headline.status && r.period_start.startsWith(String(latest)),
    );
    const later = pickLaterEstimate(rows, headline);

    // The same measure by sex, at the headline's other dimensions.
    const bySex = current
      .map((r) => ({ sex: memberOf(r.dimension_key, "sex"), row: r }))
      .filter(
        (x) =>
          x.sex !== null &&
          x.sex !== "all" &&
          specificity(x.row.dimension_key) === specificity(headline.dimension_key) + 1,
      )
      .map((x) => ({ sex: x.sex!, value: x.row.value_numeric! }))
      .sort((a, b) => a.sex.localeCompare(b.sex));

    metrics.push({
      indicatorId,
      name: indicator.name_en,
      nameNe: indicator.name_ne,
      definition: indicator.definition,
      value: headline.value_numeric,
      unit: unitById.get(indicator.default_unit_id),
      period: latest,
      periodType: headline.period_type,
      status: headline.status,
      datasetId: headline.dataset_id,
      isAdditive: indicator.is_additive,
      bySex,
      laterEstimate:
        later && later.value_numeric !== null
          ? {
              value: later.value_numeric,
              period: Number(later.period_start.slice(0, 4)),
              status: later.status,
            }
          : null,
      topicId: topic.topic_id,
      sortOrder: topic.sort_order,
    });
  }

  const grouped = new Map<string, ProfileMetric[]>();
  for (const m of metrics) {
    grouped.set(m.topicId, [...(grouped.get(m.topicId) ?? []), m]);
  }

  return [...grouped.entries()]
    .map(([topicId, ms]) => ({
      topic: topicById.get(topicId)!,
      metrics: ms.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.topic)
    .sort((a, b) => a.topic.sort_order - b.topic.sort_order);
}

export type DistributionMember = {
  memberId: string;
  name: string;
  nameNe: string | null;
  value: number;
};

export type Distribution = {
  indicatorId: string;
  dimensionId: string;
  dimensionName: string;
  dimensionNameNe: string | null;
  unitId: string;
  period: number;
  status: string;
  /** The dataset the current period's rows came from. */
  datasetId: string;
  /** Descending by value. */
  members: DistributionMember[];
};

/**
 * Indicators that have no aggregate, expressed as what they actually are.
 *
 * An indicator dimensioned by party, ministry, commodity or school level has
 * no total worth printing -- the sum of seats by party is the size of the
 * house, not a fact about any party -- so `pickAggregate` correctly returns
 * nothing for them and `placeProfile` skips them entirely. That left three
 * surfaces with a hole, and the hole was previously filled by whichever row
 * sorted first.
 *
 * This is the generic replacement. It finds, for one place, every indicator
 * whose rows carry exactly one dimension and no total, and returns the members
 * ranked. Nothing here knows what a party is: the same code serves the budget
 * by ministry and the prices by commodity that this platform intends to hold,
 * which is the point. `partyResultsFor` is now a thin alias over it.
 */
export async function distributionsFor(placeId: string): Promise<Distribution[]> {
  const [obs, inds, dims, members] = await Promise.all([
    observations(),
    indicators(),
    table<{ dimension_id: string; name_en: string; name_ne: string | null }>(
      "dimensions.parquet",
    ),
    table<{
      dimension_id: string;
      member_id: string;
      name_en: string;
      name_ne: string | null;
    }>("dimension_members.parquet"),
  ]);

  const dimName = new Map(dims.map((d) => [d.dimension_id, d.name_en]));
  const dimNameNe = new Map(dims.map((d) => [d.dimension_id, d.name_ne]));
  const unitOfIndicator = new Map(inds.map((i) => [i.indicator_id, i.default_unit_id]));
  const memberInfo = new Map(
    members.map((m) => [`${m.dimension_id}=${m.member_id}`, m]),
  );

  const byIndicator = new Map<string, Observation[]>();
  for (const o of numericAt(obs, placeId)) {
    byIndicator.set(o.indicator_id, [...(byIndicator.get(o.indicator_id) ?? []), o]);
  }

  const out: Distribution[] = [];
  for (const [indicatorId, rows] of byIndicator) {
    // Only indicators with no whole. One that has an aggregate -- explicit or
    // by a dimension that does not vary -- is a scalar with a breakdown, and
    // belongs on the ordinary headline path. Asking pickAggregate rather than
    // re-testing the key shape keeps the two definitions from drifting.
    if (pickAggregate(rows)) continue;

    // Exactly one dimension, the same one throughout. A two-dimension cube
    // without a total is a different problem and is deliberately not guessed
    // at here -- it would need a stated denominator to mean anything.
    const dimensionIds = new Set(
      rows.map((r) => r.dimension_key.split("=")[0]).filter(Boolean),
    );
    if (dimensionIds.size !== 1) continue;
    if (rows.some((r) => r.dimension_key.split("|").length !== 1)) continue;
    const dimensionId = [...dimensionIds][0];

    const latest = Math.max(...rows.map((r) => Number(r.period_start.slice(0, 4))));
    const current = rows.filter((r) => Number(r.period_start.slice(0, 4)) === latest);

    const ranked = current
      .map((r) => {
        const info = memberInfo.get(r.dimension_key);
        const memberId = r.dimension_key.slice(dimensionId.length + 1);
        return {
          memberId,
          name: info?.name_en || info?.name_ne || memberId,
          nameNe: info?.name_ne ?? null,
          value: r.value_numeric!,
        };
      })
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

    if (!ranked.length) continue;
    out.push({
      indicatorId,
      dimensionId,
      dimensionName: dimName.get(dimensionId) ?? dimensionId,
      dimensionNameNe: dimNameNe.get(dimensionId) ?? null,
      unitId: unitOfIndicator.get(indicatorId) ?? "count",
      period: latest,
      status: current[0].status,
      datasetId: current[0].dataset_id,
      members: ranked,
    });
  }
  return out;
}

export type NationalHeadline = {
  value: number;
  unit: Unit | undefined;
  period: string;
  status: string | null;
  /**
   * The dataset that supplied `value`, for its period and status. Attribution
   * resolves from this through `producerOf`, never from the indicator's
   * nominal dataset or from whichever source sorts first: population's
   * indicator row names UNFPA, but its headline is NSO's census.
   */
  datasetId: string | null;
  /** Empty when the indicator has no series to plot -- population's headline
   * comes from `populationOf`, which does not expose one. */
  points: SeriesPoint[];
  /**
   * Set when the indicator has no aggregate, so `value` is the leading
   * member rather than a total. A caller that prints `value` without reading
   * this is stating a part as if it were the whole -- which is the bug this
   * field exists to make impossible to reintroduce silently.
   */
  leading?: {
    dimensionId: string;
    dimensionName: string;
    memberName: string;
    memberNameNe: string | null;
    memberCount: number;
  };
};

/**
 * The current national figure for one indicator, however it happens to be
 * stored.
 *
 * Population is an age x sex cube; a plain series is a scalar row per year;
 * everything else with a sex or category split (literacy rate, literate
 * population, population aged 5+) is a `placeProfile` metric. Three call
 * sites -- the homepage, the topics index, and the indicators index --
 * independently re-derived this before this existed, and two of the three
 * never got the `placeProfile` fallback, which is why Education's card and
 * four rows of the indicators index rendered nothing at all: they only ever
 * checked `population` and a plain series. One function, called from all
 * three, is what keeps that from happening a fourth time.
 *
 * `distributions` is the fourth case and the reason this signature changed:
 * an indicator with no total has no national figure, and each of those three
 * sites had started to work around that separately. Pass it and they all get
 * the same honest answer -- a leading member, labelled as one.
 */
export function nationalHeadline(
  indicatorId: string,
  ctx: {
    pop: PopulationSummary | null;
    series: IndicatorSeries[];
    profile: ProfileTopic[];
    units: Unit[];
    distributions?: Distribution[];
    /** Nepal's budgetFor(), for the one indicator generic paths hold back. */
    budget?: Budget | null;
    /** Nepal's gdpFor(), for the same reason. */
    gdp?: Gdp | null;
    /** Nepal's povertyFor(), an estimate held for its margin of error. */
    poverty?: Poverty | null;
    /** Nepal's healthFor(), held so public and private stay apart. */
    health?: Health | null;
    /** Nepal's schoolsFor() (lib/schools.ts), held for its academic years. */
    schools?: Schools | null;
    /** Nepal's farmsFor() (lib/farms.ts), held as a 2022 sample estimate. */
    farms?: Farms | null;
    /** Nepal's disastersFor(). */
    disasters?: Disasters | null;
    /** Nepal's rainfallFor(), held so no chart draws it without its average. */
    rainfall?: Rainfall | null;
    /** fiscalSeriesFor() of every national fiscal-year series, by indicator. */
    fiscal?: Map<string, FiscalSeries>;
  },
): NationalHeadline | null {
  /*
    The budget's figures are fiscal years, held from every generic accessor
    (HELD_PERIOD_TYPES), so they come from budgetFor: the latest allocation,
    labelled "FY 2082/83" and as an allocation, never as a calendar year or a
    count. "Rs" rather than the unit's own symbol, which is Nepali script, as
    BudgetSection writes it on the same English pages.
  */
  if (indicatorId === SPENDING_INDICATOR) {
    const latest = ctx.budget?.spending.at(-1);
    const unit = ctx.units.find((u) => u.unit_id === "npr_current");
    return latest
      ? {
          value: latest.spent,
          unit: unit && { ...unit, symbol: "Rs " },
          period: latest.label,
          status: "Actual expenditure",
          datasetId: latest.datasetId,
          points: [],
        }
      : null;
  }
  if (indicatorId === BUDGET_INDICATOR) {
    const latest = ctx.budget?.years.at(-1);
    const unit = ctx.units.find((u) => u.unit_id === "npr_current");
    return latest
      ? {
          value: latest.allocated,
          unit: unit && { ...unit, symbol: "Rs " },
          period: latest.label,
          status: "allocation",
          datasetId: latest.datasetId,
          points: [],
        }
      : null;
  }
  // GDP's figures are fiscal years too, so they come from gdpFor: the latest
  // year, labelled "FY 2082/83" and carrying its status, because the newest
  // year is NRB's provisional estimate.
  if (indicatorId === GDP_INDICATOR) {
    const latest = ctx.gdp?.latest;
    const unit = ctx.units.find((u) => u.unit_id === "npr_current");
    return latest
      ? {
          value: latest.value,
          unit: unit && { ...unit, symbol: "Rs " },
          period: latest.label,
          status: statusLabel(latest.status),
          datasetId: latest.datasetId,
          points: [],
        }
      : null;
  }
  if (indicatorId === POVERTY_INDICATOR) {
    return ctx.poverty
      ? {
          value: ctx.poverty.rate.value,
          unit: englishUnit(ctx.units.find((u) => u.unit_id === "percent")),
          period: ctx.poverty.label,
          status: statusLabel("estimate"),
          datasetId: "nso-poverty-2023",
          points: [],
        }
      : null;
  }
  if (indicatorId === HEALTH_INDICATOR) {
    return ctx.health
      ? {
          value: ctx.health.all,
          unit: undefined,
          period: ctx.health.label.slice(-4),
          status: "registry",
          datasetId: "mohp-nhfr",
          points: [],
        }
      : null;
  }
  if (ctx.schools && indicatorId in SCHOOL_HEADLINE) {
    const y = ctx.schools.latest;
    const value = SCHOOL_HEADLINE[indicatorId](y);
    return value == null
      ? null
      : {
          value,
          unit: ctx.units.find(
            (u) =>
              u.unit_id ===
              (indicatorId === "schools"
                ? "count"
                : indicatorId === "community_school_students_per_teacher"
                  ? "ratio"
                  : "persons"),
          ),
          period: y.label,
          status: "school census",
          datasetId: "cehrd-flash",
          points: [],
        };
  }
  if (ctx.farms && indicatorId in FARM_HEADLINE) {
    const value = FARM_HEADLINE[indicatorId](ctx.farms);
    return value == null
      ? null
      : {
          value,
          unit: englishUnit(
            ctx.units.find(
              (u) =>
                u.unit_id ===
                (indicatorId === "agricultural_holding_area" ? "hectares" : "count"),
            ),
          ),
          period: ctx.farms.label,
          status: statusLabel("estimate"),
          datasetId: "nso-nsca-2021-22",
          points: [],
        };
  }
  if (indicatorId === DISASTER_INDICATOR) {
    const latest = ctx.disasters?.years.at(-1);
    return latest
      ? {
          value: latest.all.deaths,
          unit: ctx.units.find((u) => u.unit_id === "persons"),
          period: String(latest.year),
          status: "recorded",
          datasetId: "bipad-incidents",
          points: ctx.disasters!.years.map((y) => ({
            year: y.year,
            value: y.all.deaths,
            status: "actual",
          })),
        }
      : null;
  }
  if (indicatorId === RAINFALL_INDICATOR) {
    const latest = ctx.rainfall?.annual.at(-1);
    return latest
      ? {
          value: latest.mm,
          unit: englishUnit(ctx.units.find((u) => u.unit_id === "millimetres")),
          period: String(latest.year),
          status: statusLabel("estimate"),
          datasetId: "wfp-rainfall-npl",
          points: ctx.rainfall!.annual.map((y) => ({
            year: y.year,
            value: y.mm,
            status: "estimate",
          })),
        }
      : null;
  }
  // National fiscal-year series: the latest year, as "FY 2081/82", with the
  // status it was published with.
  const fiscal = ctx.fiscal?.get(indicatorId);
  if (fiscal) {
    return {
      value: fiscal.latest.value,
      unit: englishUnit(ctx.units.find((u) => u.unit_id === fiscal.unitId)),
      period: fiscal.latest.label,
      status: statusLabel(fiscal.latest.status),
      datasetId: fiscal.latest.datasetId,
      points: [],
    };
  }
  if (indicatorId === "population" && ctx.pop) {
    return {
      value: ctx.pop.total,
      unit: ctx.units.find((u) => u.unit_id === "persons"),
      period: String(ctx.pop.period),
      status: statusLabel(ctx.pop.status),
      datasetId: ctx.pop.datasetId,
      points: [],
    };
  }

  const s = ctx.series.find((x) => x.indicator.indicator_id === indicatorId);
  if (s?.latest) {
    return {
      value: s.latest.value,
      unit: s.unit,
      period: String(s.latest.year),
      status: statusLabel(s.latest.status),
      datasetId: s.latest.datasetId ?? null,
      points: s.points,
    };
  }

  const m = ctx.profile
    .flatMap((t) => t.metrics)
    .find((x) => x.indicatorId === indicatorId);
  if (m) {
    return {
      value: m.value,
      unit: m.unit,
      period: String(m.period),
      status: statusLabel(m.status),
      datasetId: m.datasetId,
      points: [],
    };
  }

  // No aggregate anywhere. If the indicator is a distribution, say which
  // member leads and how many there are; never print the member's value as
  // though it were the national figure.
  const d = ctx.distributions?.find((x) => x.indicatorId === indicatorId);
  if (d?.members.length) {
    const [leader] = d.members;
    return {
      value: leader.value,
      unit: ctx.units.find((u) => u.unit_id === d.unitId),
      period: String(d.period),
      status: statusLabel(d.status),
      datasetId: d.datasetId,
      points: [],
      leading: {
        dimensionId: d.dimensionId,
        dimensionName: d.dimensionName,
        memberName: leader.name,
        memberNameNe: leader.nameNe,
        memberCount: d.members.length,
      },
    };
  }

  return null;
}

/** Local units of a district, for routing and listing. */
export async function localUnitBySlug(
  districtPlaceId: string,
  slug: string,
): Promise<Place | undefined> {
  return (await localUnitsOf(districtPlaceId)).find((p) => p.slug === slug);
}

/** Every (province, district, local) slug triple, for static generation. */
export async function allLocalUnitPaths(): Promise<
  { province: string; district: string; local: string }[]
> {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const LOCAL = new Set([
    "metropolitan",
    "sub_metropolitan",
    "municipality",
    "rural_municipality",
  ]);
  const out: { province: string; district: string; local: string }[] = [];
  for (const p of all) {
    if (!LOCAL.has(p.place_type) || !p.parent_place_id) continue;
    const district = byId.get(p.parent_place_id);
    const province = district?.parent_place_id
      ? byId.get(district.parent_place_id)
      : undefined;
    if (!district || !province) continue;
    out.push({ province: province.slug, district: district.slug, local: p.slug });
  }
  return out;
}

/* ------------------------------------------------- interactive metric maps */

import { breakdowns, censusShare } from "./breakdowns";
import { labelBox, layoutLabels } from "./maplabels";
import { parseGeometry, projector, toPath } from "./geo";
import type { Metric, MetricMapFeature } from "@/components/MetricMap";

/**
 * Everything an interactive map needs, computed at build time.
 *
 * Geometry, projection and label placement are all metric-independent, so they
 * happen here and ship as strings. The browser only recolours. That is what
 * keeps an interactive map from meaning "send the geometry to the client and
 * hope".
 */
export async function metricMapFor(
  shown: Place[],
  indicatorIds: string[],
  frame: { maxWidth: number; maxHeight: number },
): Promise<{
  features: MetricMapFeature[];
  metrics: Metric[];
  width: number;
  height: number;
  /** Outlines of the shown places' parents -- the seven provinces around 77
   *  districts -- in the same projection, for a map to draw as group
   *  boundaries. Empty when the shapes share one parent or none. */
  groups: string[];
} | null> {
  const [geo, obs, inds, us, currentPlaces] = await Promise.all([
    boundaries(),
    observations(),
    indicators(),
    units(),
    places(),
  ]);

  const wanted = new Map(shown.map((p) => [p.place_id, p]));
  /*
    Hrefs resolve against every place, not just the ones being drawn.
    `wanted` is one sibling set -- callers pass districts, or local units -- so
    a district's parent province was never in it and hrefFor returned null for
    all 77. Every MetricMap therefore rendered zero links, silently breaking the
    invariant in docs/visualization.md:164 that every map shape is a real,
    keyboard-reachable link. Choropleth was unaffected because mapFor already
    resolves against the full list, which is why /places had links and every
    topic, indicator and district map did not.
  */
  // `currentPlaces`, not the exported allPlaces(): a map shape for a district
  // abolished in 2015 has no page to link to. The two names mean opposite
  // things and this one arrived from a branch that predated the distinction.
  const byId = new Map(currentPlaces.map((p) => [p.place_id, p]));
  const shapes = geo
    .filter((g) => wanted.has(g.place_id))
    .map((g) => ({
      place: wanted.get(g.place_id)!,
      rings: parseGeometry(g.geometry_geojson),
    }))
    .filter((s) => s.rings.length > 0);

  if (!shapes.length) return null;

  const { width, height, project } = projector(
    shapes.map((s) => s.rings),
    frame,
  );

  const boxes = new Map(
    shapes.map((s) => [s.place.place_id, labelBox(s.rings, project)] as const),
  );
  const layout = layoutLabels(shapes, {
    name: (s) => s.place.name_en,
    box: (s) => boxes.get(s.place.place_id)!,
    width,
    height,
  });

  const placedBy = new Map(
    layout.placed.map((p) => [p.item.place.place_id, p] as const),
  );
  const dottedIds = new Set(layout.dotted.map((d) => d.item.place.place_id));

  /* Label positions to a tenth of a unit, finer than any screen draws:
     written at full float precision they were 18 digits apiece, in the HTML
     and again in the payload. */
  const tenth = (v: number) => Math.round(v * 10) / 10;
  const features: MetricMapFeature[] = shapes.map((s) => {
    const placed = placedBy.get(s.place.place_id);
    const box = boxes.get(s.place.place_id)!;
    return {
      placeId: s.place.place_id,
      name: s.place.name_en,
      href: (() => {
        const h = hrefFor(s.place, byId);
        return h ? h : h;
      })(),
      path: toPath(s.rings, project),
      label: placed
        ? {
            lines: placed.lines,
            x: tenth(placed.at.x),
            y: tenth(placed.at.y),
            fontSize: placed.fontSize,
          }
        : null,
      dot: dottedIds.has(s.place.place_id)
        ? { x: tenth(box.x), y: tenth(box.y) }
        : null,
    };
  });

  // One metric per requested indicator, keeping only those with real coverage.
  const metrics: Metric[] = indicatorIds
    .map((indicatorId): Metric | null => {
      const indicator = inds.find((i) => i.indicator_id === indicatorId);
      if (!indicator) return null;
      /* A census breakdown's headline value is its base -- every household,
         say -- which maps nothing worth reading. Such a table is mapped as the
         share its breakdown names: "Electric lighting", not "Households by
         main source of lighting". */
      const breakdown = breakdowns[indicatorId];
      const values: Record<string, number> = {};
      for (const place of shown) {
        const rows = numericAt(obs, place.place_id, indicatorId);
        const row = pickHeadline(rows);
        if (row?.value_numeric == null) continue;
        if (!breakdown) {
          values[place.place_id] = row.value_numeric;
          continue;
        }
        const share = censusShare(
          indicatorId,
          rows,
          Number(row.period_start.slice(0, 4)),
        );
        if (share) values[place.place_id] = share.share;
      }
      if (Object.keys(values).length === 0) return null;
      if (breakdown)
        return {
          id: indicatorId,
          label: breakdown.label,
          unit: us.find((u) => u.unit_id === "percent"),
          values,
          note: `share of ${breakdown.base}, not additive across places`,
        };
      return {
        id: indicatorId,
        label: indicator.name_en,
        unit: us.find((u) => u.unit_id === indicator.default_unit_id),
        values,
        note: indicator.is_additive ? undefined : "not additive across places",
      };
    })
    .filter((m): m is Metric => m !== null);

  if (!metrics.length) return null;

  /* Each level is simplified on its own at ingestion (hdx_boundaries.py:
     provinces at 0.004 degrees, districts at 0.006), so a province edge can
     sit up to about 0.006 degrees off the district edges beneath it: under a
     pixel on a page-width map, and covered by the outline's own stroke. */
  const parents = new Set(
    shapes.map((s) => s.place.parent_place_id).filter((id): id is string => !!id),
  );
  const groups =
    parents.size > 1
      ? geo
          .filter((g) => parents.has(g.place_id))
          .map((g) => toPath(parseGeometry(g.geometry_geojson), project))
          .filter((d) => d.length > 0)
      : [];
  return { features, metrics, width, height, groups };
}

/** Page for a place, given the set of places on this map. */
/**
 * A place's page URL, or null where it has no page.
 *
 * `all` must be the full place list: URLs are hierarchical, so a district needs
 * its province and a local unit needs its district *and* province. Passing only
 * the places being drawn resolves nothing below province level.
 *
 * Local units were missing entirely, which is why district maps of their own
 * local governments drew eleven shapes and no links, while all eleven had
 * published pages.
 */
function hrefFor(place: Place, all: Map<string, Place>): string | null {
  if (place.place_type === "province") return `/np/${place.slug}/`;

  const parent = place.parent_place_id ? all.get(place.parent_place_id) : undefined;
  if (place.place_type === "district") {
    return parent ? `/np/${parent.slug}/${place.slug}/` : null;
  }

  const grandparent = parent?.parent_place_id
    ? all.get(parent.parent_place_id)
    : undefined;
  if (parent && grandparent) {
    return `/np/${grandparent.slug}/${parent.slug}/${place.slug}/`;
  }
  return null;
}

/* ------------------------------------------------------- benchmark context */

export type BenchmarkRow = {
  placeId: string;
  name: string;
  href: string | null;
  value: number;
  /** True for the place the page is about. */
  isSubject: boolean;
  /** Rank among peers of the same type, where that is meaningful. */
  rank?: { position: number; of: number };
};

export type Benchmark = {
  indicatorId: string;
  label: string;
  unit: Unit | undefined;
  period: number;
  isAdditive: boolean;
  rows: BenchmarkRow[];
};

/**
 * A place's value beside its parents' and the nation's.
 *
 * This answers the question place pages were not answering. A district page said
 * "literacy 72.4%" and left the reader with no way to know whether that is good.
 * Putting the province and Nepal next to it costs three rows and turns a number
 * into a judgement.
 *
 * Only real values. If an ancestor has no published figure for an indicator its
 * row is absent rather than interpolated -- a benchmark against a number we
 * invented would be worse than no benchmark, because it would look like context.
 *
 * Additive indicators are excluded from the ancestor comparison on purpose:
 * Dhading's population against Nepal's is not a benchmark, it is a share, and
 * showing it as a bar chart of three wildly different magnitudes tells a reader
 * nothing they did not already know. Rates and ratios are what benchmark
 * usefully.
 */
export async function benchmarksFor(
  place: Place,
  indicatorIds: string[],
): Promise<Benchmark[]> {
  const [all, obs, inds, us] = await Promise.all([
    places(),
    observations(),
    indicators(),
    units(),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));

  // The place, then each ancestor up to the country.
  const lineage: Place[] = [place];
  let cursor: Place | undefined = place;
  while (cursor?.parent_place_id) {
    cursor = byId.get(cursor.parent_place_id);
    if (cursor) lineage.push(cursor);
  }

  const hrefFor = (p: Place): string | null => {
    if (p.place_type === "country") return "/";
    if (p.place_type === "province") return `/np/${p.slug}/`;
    const parent = p.parent_place_id ? byId.get(p.parent_place_id) : undefined;
    if (p.place_type === "district" && parent) return `/np/${parent.slug}/${p.slug}/`;
    const gp = parent?.parent_place_id ? byId.get(parent.parent_place_id) : undefined;
    if (parent && gp) return `/np/${gp.slug}/${parent.slug}/${p.slug}/`;
    return null;
  };

  const valueFor = (placeId: string, indicatorId: string) =>
    pickHeadline(numericAt(obs, placeId, indicatorId));

  const out: Benchmark[] = [];
  for (const indicatorId of indicatorIds) {
    const indicator = inds.find((i) => i.indicator_id === indicatorId);
    if (!indicator || indicator.is_additive) continue;

    const own = valueFor(place.place_id, indicatorId);
    if (!own?.value_numeric) continue;

    const rows: BenchmarkRow[] = [];
    for (const ancestor of lineage) {
      const row = valueFor(ancestor.place_id, indicatorId);
      if (row?.value_numeric == null) continue;
      rows.push({
        placeId: ancestor.place_id,
        name: ancestor.place_type === "country" ? "Nepal" : ancestor.name_en,
        href: ancestor.place_id === place.place_id ? null : hrefFor(ancestor),
        value: row.value_numeric,
        isSubject: ancestor.place_id === place.place_id,
      });
    }
    if (rows.length < 2) continue; // A benchmark of one is not a benchmark.

    /*
      Qualify an ancestor that shares the subject's name.

      Kathmandu Metropolitan City sits in Kathmandu District, so its benchmark
      read "Kathmandu 90.5%" above "Kathmandu 89.2%" and a reader had no way
      to tell which was which. 18 local governments are in this position, and
      three of them share a name with their *province* rather than their
      district -- Koshi rural municipality is in Koshi Province, and so are
      Bagmati and Gandaki in theirs.

      Only the colliding ancestors are qualified, and never the subject: the
      page is about that place, its name is in the h1 above, and appending a
      type to it would read as a correction rather than a clarification.
    */
    const nameCounts = new Map<string, number>();
    for (const r of rows) nameCounts.set(r.name, (nameCounts.get(r.name) ?? 0) + 1);
    for (const r of rows) {
      if (r.isSubject || (nameCounts.get(r.name) ?? 0) < 2) continue;
      const type = byId.get(r.placeId)?.place_type;
      const suffix =
        type === "district"
          ? " District"
          : type === "province"
            ? " Province"
            : LOCAL_UNIT_TYPE_SUFFIX[type ?? ""];
      if (suffix) r.name = `${r.name}${suffix}`;
    }

    // Rank among peers of the same type, which is the other half of "is this
    // high or low" -- 72.4% means more once you know it is 61st of 77.
    // Reuse the numeric index. Scanning 308,060 rows for each of 837
    // profiles made the full literacy benchmark time out in CI.
    const peers = numericOf(obs, indicatorId)
      .filter(
        (o) =>
          o.place_id !== null && byId.get(o.place_id)?.place_type === place.place_type,
      )
      .reduce((acc, o) => {
        const existing = acc.get(o.place_id!);
        if (!existing) acc.set(o.place_id!, [o]);
        else existing.push(o);
        return acc;
      }, new Map<string, Observation[]>());

    const ranked = [...peers.entries()]
      .map(([id, rows_]) => ({ id, value: pickHeadline(rows_)?.value_numeric ?? null }))
      .filter((r): r is { id: string; value: number } => r.value !== null)
      .sort((a, b) => b.value - a.value);
    const position = ranked.findIndex((r) => r.id === place.place_id);
    const subject = rows.find((r) => r.isSubject);
    if (subject && position >= 0 && ranked.length > 2) {
      subject.rank = { position: position + 1, of: ranked.length };
    }

    out.push({
      indicatorId,
      label: indicator.name_en,
      unit: us.find((u) => u.unit_id === indicator.default_unit_id),
      period: Number(own.period_start.slice(0, 4)),
      isAdditive: indicator.is_additive,
      rows,
    });
  }
  return out;
}

/* -------------------------------------------------- composition & spread */

/**
 * Indicators that are census partitions: a table split by its own categories,
 * whose single national value is only the table's total. Anywhere an
 * indicator is reduced to one number, that number has to say so -- otherwise
 * "Population by type of disability: 29,164,578" reads as 29 million disabled
 * people. scripts/build-compare-index.mjs keeps the same list, being plain JS.
 */
export const PARTITION_INDICATORS: ReadonlySet<string> = new Set([
  "households_by_drinking_water",
  "households_by_cooking_fuel",
  "households_by_lighting",
  "households_by_toilet",
  "households_by_house_ownership",
  "households_by_wall_material",
  "households_by_roof_material",
  "households_by_female_property",
  "households_by_size",
  // Multi-response rather than a partition, but the same hazard: its single
  // national value is only the household total, not a count of anything owned.
  "households_by_facility",
  "population_by_disability",
  "population_by_religion",
  "population_by_mother_tongue",
  "population_by_caste_ethnicity",
  "population_by_education_level",
  "population_by_school_attendance",
  "population_by_economic_activity",
  "population_by_industry",
  "population_by_employment_status",
  "population_by_occupation",
  "population_by_marital_status",
  "population_by_birth_registration",
  "absent_population_by_country",
  "absent_population_by_reason",
]);

export type CompositionData = {
  total: number;
  slices: { id: string; label: string; value: number; tone: number }[];
};

/**
 * A dimension's members for one place, as parts of a whole.
 *
 * Reads the member vocabulary and its declared sort order from the warehouse
 * rather than hardcoding it, so a source that adds a category shows up here
 * instead of being silently dropped -- which for a 100% bar would renormalise
 * every proportion in it without any visible sign.
 */
export async function compositionFor(
  place: Place,
  indicatorId: string,
  dimensionId: string,
  sex: "all" | "female" | "male" = "all",
): Promise<CompositionData | null> {
  const [obs, byObs, members] = await Promise.all([
    observations(),
    dimensionsByObservation(),
    table<{
      dimension_id: string;
      member_id: string;
      name_en: string;
      sort_order: number;
    }>("dimension_members.parquet"),
  ]);

  const rows = numericAt(obs, place.place_id, indicatorId).filter((o) => {
    const d = byObs.get(o.observation_id);
    const member = d?.get(dimensionId);
    // Total members are the whole, not a part. A dimension with no sex
    // breakdown (the household tables) counts as all sexes, so asking it for
    // women alone finds nothing rather than every household.
    return member !== undefined && member !== "all" && (d?.get("sex") ?? "all") === sex;
  });
  if (!rows.length) return null;

  const vocab = members
    .filter((m) => m.dimension_id === dimensionId && m.member_id !== "all")
    .sort((a, b) => a.sort_order - b.sort_order);

  const slices = vocab
    .map((m, i) => {
      const row = rows.find(
        (o) => byObs.get(o.observation_id)?.get(dimensionId) === m.member_id,
      );
      return row?.value_numeric != null
        ? {
            id: m.member_id,
            label: m.name_en,
            value: row.value_numeric,
            /*
              Ordered categories get ordered colour, starting at tone 1 rather
              than 0. Tone 0 is very nearly the page, so putting the largest
              category there made a bar that is 72% one thing look empty. The
              ramp still runs monotonically -- darker means less literate -- it
              just starts somewhere visible.
            */
            tone: 1 + Math.min(3, Math.round((i / Math.max(1, vocab.length - 1)) * 3)),
          }
        : null;
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  if (!slices.length) return null;
  return { total: slices.reduce((sum, s) => sum + s.value, 0), slices };
}

export type FacilityData = {
  /** Member 'all': every private household. */
  total: number;
  /** Households owning none of the listed facilities. */
  none: number;
  /** Households owning at least one. none + atLeastOne = total, exactly. */
  atLeastOne: number;
  /** One row per facility, in the vocabulary's order. Values overlap. */
  items: { id: string; label: string; value: number }[];
};

/**
 * Households owning each amenity or asset, for one place.
 *
 * Deliberately NOT compositionFor: that computes the whole as the sum of the
 * members, and this table is multi-response -- a household owning a radio and
 * a television sits under both, so the sum of the members is a count of
 * nothing. The whole here is member 'all', the private-household total, and
 * each facility is read as a share of it.
 */
export async function facilitiesFor(place: Place): Promise<FacilityData | null> {
  const [obs, byObs, members] = await Promise.all([
    observations(),
    dimensionsByObservation(),
    table<{
      dimension_id: string;
      member_id: string;
      name_en: string;
      sort_order: number;
    }>("dimension_members.parquet"),
  ]);

  const valueOf = new Map<string, number>();
  for (const o of numericAt(obs, place.place_id, "households_by_facility")) {
    const member = byObs.get(o.observation_id)?.get("household_facility");
    if (member && o.value_numeric !== null) valueOf.set(member, o.value_numeric);
  }
  const total = valueOf.get("all");
  const none = valueOf.get("none");
  const atLeastOne = valueOf.get("at_least_one");
  if (total === undefined || none === undefined || atLeastOne === undefined) {
    return null;
  }

  const items = members
    .filter(
      (m) =>
        m.dimension_id === "household_facility" &&
        !["all", "none", "at_least_one"].includes(m.member_id),
    )
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((m) => {
      const value = valueOf.get(m.member_id);
      return value === undefined ? [] : [{ id: m.member_id, label: m.name_en, value }];
    });
  return items.length ? { total, none, atLeastOne, items } : null;
}

/**
 * National results for a party-dimensioned indicator, ranked highest first.
 *
 * Built for the 2026 House of Representatives results specifically, not as a
 * generic "any dimension breakdown" API -- there is one election's worth of
 * data, the catalog itself declares a future election is a new indicator_id
 * rather than a new period on this one, and `compositionFor` already covers
 * the shape where a second dimension (sex) needs excluding. A party
 * breakdown has no such companion dimension, and no generic "all" member to
 * prefer, which is exactly why the ordinary placeProfile headline picked an
 * arbitrary party rather than the actual winner: nothing in that path knows
 * "highest" is the question here, because for every other dimensioned
 * indicator on the site it isn't.
 */
export async function partyResultsFor(
  indicatorId: string,
): Promise<{ partyId: string; name: string; nameNe: string | null; value: number }[]> {
  const [obs, dims, members, np] = await Promise.all([
    observations(),
    table<{ observation_id: string; dimension_id: string; member_id: string }>(
      "observation_dimensions.parquet",
    ),
    table<{
      dimension_id: string;
      member_id: string;
      name_en: string;
      name_ne: string | null;
    }>("dimension_members.parquet"),
    country(),
  ]);
  if (!np) return [];

  const partyOf = new Map<string, string>();
  for (const d of dims) {
    if (d.dimension_id === "party") partyOf.set(d.observation_id, d.member_id);
  }
  const nameOf = new Map(
    members.filter((m) => m.dimension_id === "party").map((m) => [m.member_id, m]),
  );

  return obs
    .filter(
      (o) =>
        o.place_id === np.place_id &&
        o.indicator_id === indicatorId &&
        o.value_numeric !== null,
    )
    .map((o) => {
      const partyId = partyOf.get(o.observation_id);
      const info = partyId ? nameOf.get(partyId) : undefined;
      return partyId
        ? {
            partyId,
            name: info?.name_en || info?.name_ne || partyId,
            nameNe: info?.name_ne ?? null,
            value: o.value_numeric!,
          }
        : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => b.value - a.value);
}

export type ConstituencyParty = {
  partyId: string;
  party: string;
  partyNe: string | null;
  votes: number;
};

export type ConstituencyResult = {
  placeId: string;
  /** "Gulmi 2": the district's name with the constituency number. */
  name: string;
  nameNe: string | null;
  provinceId: string;
  province: string;
  /** The winner's name as ECN publishes it, Devanagari, never transliterated. */
  member: string | null;
  winner: ConstituencyParty;
  runnerUp: ConstituencyParty | null;
  /** Votes counted across every party in the constituency. */
  totalVotes: number;
  /** Winner's votes over the runner-up's. */
  margin: number;
  /** Margin as a share of the constituency's counted votes, 0..100. */
  marginPct: number;
};

/**
 * Every House constituency's first-past-the-post result: per-party votes,
 * the winner, and the margin.
 *
 * Use the declared winner. If independents can reach the top two, use
 * the reviewed seat margin computed before grouping candidates by party. The winner's name comes from `hor_fptp_elected_member`, whose
 * `value_text` is the name exactly as ECN prints it (see "never
 * transliterate" in CLAUDE.md). A constituency with votes but no elected
 * member row is returned with `member: null` rather than dropped: a missing
 * name must read as a gap, not shrink the house.
 */
export async function constituencyResults(): Promise<ConstituencyResult[]> {
  const [obs, all, members] = await Promise.all([
    observations(),
    places(),
    table<{
      dimension_id: string;
      member_id: string;
      name_en: string;
      name_ne: string | null;
    }>("dimension_members.parquet"),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const partyInfo = new Map(
    members.filter((m) => m.dimension_id === "party").map((m) => [m.member_id, m]),
  );
  const partyOf = (key: string) => {
    const m = /^party=([^|]+)$/.exec(key);
    return m ? m[1] : null;
  };
  const asParty = (partyId: string, votes: number): ConstituencyParty => {
    const info = partyInfo.get(partyId);
    return {
      partyId,
      party: info?.name_en || info?.name_ne || partyId,
      partyNe: info?.name_ne ?? null,
      votes,
    };
  };

  const votesByPlace = new Map<string, Map<string, number>>();
  const declared = new Map<string, string>();
  // The aggregate snapshot pools independent votes. Only three constituencies
  // need additional evidence. The ECN refresh verifies these seat margins
  // against individual results in memory before discarding candidate rows.
  const checks = JSON.parse(
    fs.readFileSync(
      path.join(DIST, "../../ingestion/snapshots/ecn_hor_2026_margins.json"),
      "utf8",
    ),
  ) as {
    placeId: string;
    independentTotal: number;
    winningVotes: number;
    margin: number;
    runnerUpParty: string;
  }[];
  const reviewed = new Map(checks.map((c) => [c.placeId, c]));
  const memberByPlace = new Map<string, string>();
  for (const o of obs) {
    if (!o.place_id) continue;
    if (o.indicator_id === "hor_fptp_votes_received" && o.value_numeric !== null) {
      const partyId = partyOf(o.dimension_key);
      if (!partyId) continue;
      const per = votesByPlace.get(o.place_id) ?? new Map<string, number>();
      per.set(partyId, (per.get(partyId) ?? 0) + o.value_numeric);
      votesByPlace.set(o.place_id, per);
    }
    if (o.indicator_id === "hor_fptp_elected_member" && o.value_text) {
      const party = partyOf(o.dimension_key);
      if (party) declared.set(o.place_id, party);
      memberByPlace.set(o.place_id, o.value_text);
    }
  }

  const out: ConstituencyResult[] = [];
  for (const [placeId, per] of votesByPlace) {
    const place = byId.get(placeId);
    if (!place || place.place_type !== "electoral_constituency") continue;
    const district = place.parent_place_id ? byId.get(place.parent_place_id) : null;
    const province = district?.parent_place_id
      ? byId.get(district.parent_place_id)
      : null;
    const ranked = [...per.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length === 0) continue;
    const winnerId = declared.get(placeId) ?? ranked[0][0];
    const pool = per.get("independent") ?? 0;
    const check = reviewed.get(placeId);
    if (check) reviewed.delete(placeId);
    const atRisk =
      winnerId === "independent" || (pool > 0 && pool >= (ranked[1]?.[1] ?? 0));
    if (atRisk !== !!check || (check && pool !== check.independentTotal))
      throw new Error("Review independent candidates in " + place.name_en);
    const votes = check?.winningVotes ?? per.get(winnerId);
    const other = check?.runnerUpParty ?? ranked[1]?.[0] ?? "";
    const second = check ? check.winningVotes - check.margin : per.get(other);
    if (
      !votes ||
      second == null ||
      second >= votes ||
      second < 0 ||
      (winnerId !== "independent" && votes !== per.get(winnerId)) ||
      (other !== "independent" && second !== per.get(other)) ||
      (winnerId === "independent" && votes > pool) ||
      (other === "independent" && second > pool) ||
      ranked.some(
        ([party, n]) => party !== "independent" && party !== winnerId && n > second,
      )
    )
      throw new Error("Inconsistent seat result in " + place.name_en);
    const winner = asParty(winnerId, votes);
    const runnerUp = asParty(other, second);
    const totalVotes = ranked.reduce((s, [, v]) => s + v, 0);
    const margin = winner.votes - runnerUp.votes;
    out.push({
      placeId,
      name: place.name_en,
      nameNe: place.name_ne,
      provinceId: province?.place_id ?? "",
      province: province?.name_en ?? "",
      member: memberByPlace.get(placeId) ?? null,
      winner,
      runnerUp,
      totalVotes,
      margin,
      marginPct: totalVotes > 0 ? (margin / totalVotes) * 100 : 0,
    });
  }
  if (reviewed.size || checks.length !== new Set(checks.map((c) => c.placeId)).size)
    throw new Error("Unmatched or duplicate constituency margin");
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * National proportional-representation votes by party, with each party's
 * FPTP seat count beside them. PR *seats* are deliberately absent: the data
 * holds PR votes, and presenting a computed allocation as a result would
 * put a fabricated figure on the page.
 */
export async function partyNationalResults(): Promise<
  {
    partyId: string;
    name: string;
    nameNe: string | null;
    fptpSeats: number;
    prVotes: number | null;
    prSharePct: number | null;
  }[]
> {
  const [seats, prVotes, prShare] = await Promise.all([
    partyResultsFor("hor_fptp_seats_won"),
    partyResultsFor("hor_pr_votes_received"),
    partyResultsFor("hor_pr_vote_share_pct"),
  ]);
  const rows = new Map<
    string,
    {
      partyId: string;
      name: string;
      nameNe: string | null;
      fptpSeats: number;
      prVotes: number | null;
      prSharePct: number | null;
    }
  >();
  const row = (p: { partyId: string; name: string; nameNe: string | null }) => {
    let r = rows.get(p.partyId);
    if (!r) {
      r = {
        partyId: p.partyId,
        name: p.name,
        nameNe: p.nameNe,
        fptpSeats: 0,
        prVotes: null,
        prSharePct: null,
      };
      rows.set(p.partyId, r);
    }
    return r;
  };
  for (const p of seats) row(p).fptpSeats = p.value;
  for (const p of prVotes) row(p).prVotes = p.value;
  for (const p of prShare) row(p).prSharePct = p.value;
  return [...rows.values()].sort(
    (a, b) => b.fptpSeats - a.fptpSeats || (b.prVotes ?? 0) - (a.prVotes ?? 0),
  );
}

/** Every peer value for an indicator, for locating one place in a distribution. */
export async function spreadFor(
  placeType: string,
  indicatorId: string,
): Promise<{ id: string; value: number }[]> {
  const [obs, all] = await Promise.all([observations(), places()]);
  const typeOf = new Map(all.map((p) => [p.place_id, p.place_type]));
  const perPlace = new Map<string, Observation[]>();
  for (const o of numericOf(obs, indicatorId)) {
    if (!o.place_id || typeOf.get(o.place_id) !== placeType) {
      continue;
    }
    perPlace.set(o.place_id, [...(perPlace.get(o.place_id) ?? []), o]);
  }
  return [...perPlace.entries()]
    .map(([id, rows]) => ({ id, value: pickHeadline(rows)?.value_numeric ?? null }))
    .filter((r): r is { id: string; value: number } => r.value !== null);
}

/* ------------------------------------------------------------- comparison */

export type CompareData = {
  places: {
    placeId: string;
    name: string;
    href: string | null;
    values: Record<string, number>;
  }[];
  metrics: { id: string; label: string; unit: Unit | undefined; isAdditive: boolean }[];
};

/**
 * A set of peer places on a shared metric set.
 *
 * Level-agnostic on purpose: pass a province's districts, a district's local
 * governments or the seven provinces and the shape of the answer is identical.
 * That is what lets one comparison component serve every level of the hierarchy
 * rather than each page growing its own.
 *
 * A metric with no coverage across the whole peer set is dropped, because an
 * entirely empty column is furniture. A metric missing for *some* places is
 * kept, with those cells absent so the interface can render a dash -- absence and
 * zero must not look alike.
 */
export async function compareFor(
  peers: Place[],
  indicatorIds: string[],
): Promise<CompareData | null> {
  if (!peers.length) return null;
  const [obs, inds, us, all] = await Promise.all([
    observations(),
    indicators(),
    units(),
    places(),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const peerIds = new Set(peers.map((p) => p.place_id));

  // Each peer's own rows, in export order, so the grouping below -- and the
  // key order of every place's values -- is what a full scan produced.
  const relevant = [...peerIds].flatMap((id) =>
    numericAt(obs, id).filter((o) => indicatorIds.includes(o.indicator_id)),
  );

  const grouped = new Map<string, Map<string, Observation[]>>();
  for (const o of relevant) {
    let byIndicator = grouped.get(o.place_id!);
    if (!byIndicator) grouped.set(o.place_id!, (byIndicator = new Map()));
    byIndicator.set(o.indicator_id, [...(byIndicator.get(o.indicator_id) ?? []), o]);
  }

  const hrefFor = (p: Place): string | null => {
    const parent = p.parent_place_id ? byId.get(p.parent_place_id) : undefined;
    if (p.place_type === "province") return `/np/${p.slug}/`;
    if (p.place_type === "district" && parent) return `/np/${parent.slug}/${p.slug}/`;
    const gp = parent?.parent_place_id ? byId.get(parent.parent_place_id) : undefined;
    if (parent && gp) return `/np/${gp.slug}/${parent.slug}/${p.slug}/`;
    return null;
  };

  const placesOut = peers.map((p) => {
    const values: Record<string, number> = {};
    for (const [indicatorId, rows] of grouped.get(p.place_id) ?? []) {
      const row = pickHeadline(rows);
      if (row?.value_numeric != null) values[indicatorId] = row.value_numeric;
    }
    return { placeId: p.place_id, name: p.name_en, href: hrefFor(p), values };
  });

  const metrics = indicatorIds
    .map((id) => {
      const indicator = inds.find((i) => i.indicator_id === id);
      if (!indicator) return null;
      // An entirely empty column is furniture, not information.
      if (!placesOut.some((p) => p.values[id] !== undefined)) return null;
      return {
        id,
        label: indicator.name_en,
        unit: us.find((u) => u.unit_id === indicator.default_unit_id),
        isAdditive: indicator.is_additive,
      };
    })
    .filter((m): m is NonNullable<typeof m> => m !== null);

  if (!metrics.length) return null;
  return { places: placesOut, metrics };
}
