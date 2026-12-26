/**
 * Build the comparison index from published data.
 *
 * Runs before `next build`, reading the same Parquet the pages read and
 * writing generated/compare-index.json.
 *
 * Why a separate asset rather than props on the page: /compare has no server
 * to ask, so the places a reader might pick have to be on the client already.
 * Embedding 838 places in the page's HTML would make one route carry the
 * weight of a comparison nobody has asked for yet; a file fetched on first
 * interaction costs nothing until it is used, which is the same bargain the
 * search index already strikes.
 *
 * Only measures published below the national level are included. The
 * national series are left out because a comparison of two districts on a
 * figure that exists for neither is not a comparison -- it is four dashes.
 * The census household partitions are left out too; see PARTITIONS.
 *
 * Rows are arrays rather than objects. Named keys on 838 records cost more in
 * repeated key text than the file does in values.
 */

import fs from "node:fs";
import path from "node:path";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { heldIds, idsWith, readSite } from "./build-registry.mjs";
import { publishedAliases } from "../lib/search-normalize.mjs";
import { writeBreakdowns } from "./build-breakdowns.mjs";
import { writeWards } from "./build-wards.mjs";
import { writeExplorer, writeLeads } from "./build-explorer.mjs";
import { writeRankings } from "./build-rankings.mjs";
import { profileMeasures } from "./profile-measures.mjs";
import { writeProfileTables } from "./profile-tables.mjs";
import { writeGroupTables } from "./group-tables.mjs";
import { writeCompareTopics } from "./compare-topics.mjs";

const DIST = path.join(process.cwd(), "..", "publish", "dist");
const OUT = path.join(process.cwd(), "generated", "compare-index.json");

/** Place types a reader can compare. Protected areas are not local units. */
const COMPARABLE = new Set([
  "country",
  "province",
  "district",
  "municipality",
  "rural_municipality",
  "metropolitan",
  "sub_metropolitan",
]);

/*
  Indicators that exist below the national level but are partitions -- private
  households split by water source, cooking fuel, lighting, toilet. Their
  headline value is the partition's total, which is the same private-household
  count for all four, so including them added four identical columns under four
  different names. A partition is compared as a partition, on the place page,
  not as a single number here.
*/
const PARTITIONS = new Set([
  "households_by_drinking_water",
  "households_by_cooking_fuel",
  "households_by_lighting",
  "households_by_toilet",
  "households_by_house_ownership",
  "households_by_wall_material",
  "households_by_roof_material",
  "households_by_female_property",
  "households_by_size",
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

async function read(file) {
  const full = path.join(DIST, file);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing ${file}. Run \`python -m publish.export\` first.`);
  }
  const rows = await parquetReadObjects({ file: await asyncBufferFromFile(full) });
  // BIGINT arrives as a JS BigInt and throws on contact with a number; DATE
  // arrives as a Date at UTC midnight. Same normalisation as lib/data.ts.
  return rows.map((r) => {
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === "bigint") r[k] = Number(v);
      else if (v instanceof Date) r[k] = v.toISOString().slice(0, 10);
    }
    return r;
  });
}

// Held from reader pages until every displayed period goes through
// formatPeriod (ADR-0011); kept in step with lib/data.ts by data.test.ts.
const HELD_PERIOD_TYPES = new Set([
  "fiscal_year",
  "fiscal_year_to_date",
  "month",
  "multi_year",
  "season",
]);
const site = readSite();
const OWN_VIEW_DATASETS = new Set(idsWith(site.datasets, "ownView"));
const HELD_DATASETS = new Set(idsWith(site.datasets, "held"));
const HELD_INDICATORS = new Set(heldIds(site.indicators));

const [places, allObservations, indicators, units, placeNames] = await Promise.all([
  read("places.parquet"),
  read("observations.parquet"),
  read("indicators.parquet"),
  read("units.parquet"),
  read("place_names.parquet"),
]);
const observations = allObservations.filter(
  // Held datasets, each with its reason at HELD_DATASETS in lib/data.ts.
  (o) =>
    !HELD_PERIOD_TYPES.has(o.period_type) &&
    !OWN_VIEW_DATASETS.has(o.dataset_id) &&
    !HELD_INDICATORS.has(o.indicator_id) &&
    !HELD_DATASETS.has(o.dataset_id),
);

const byId = new Map(places.map((p) => [p.place_id, p]));

/* ------------------------------------------------------------ geography */

/**
 * The hierarchical path a place is addressed by, which is also its URL.
 *
 * Used as the identifier in `?p=` because it is readable, stable, and unique
 * where a name is not: 22 local-government names are shared across districts,
 * and four places are called Madi.
 */
function pathOf(place) {
  if (place.place_type === "country") return "nepal";
  const parts = [place.slug];
  let cursor = place;
  while (cursor.parent_place_id) {
    cursor = byId.get(cursor.parent_place_id);
    if (!cursor || cursor.place_type === "country") break;
    parts.unshift(cursor.slug);
  }
  return parts.join("/");
}

/** Ancestors, nearest first. A reader comparing a place with its own parent
 *  is double-counting, and the page says so rather than refusing. */
function ancestorPaths(place) {
  const out = [];
  let cursor = place;
  while (cursor.parent_place_id) {
    cursor = byId.get(cursor.parent_place_id);
    if (!cursor) break;
    out.push(pathOf(cursor));
  }
  return out;
}

/* ------------------------------------------------------------- measures */

// Deepest level each indicator reaches. Anything that stops at the country is
// not comparable between places -- and nor is anything that exists only on a
// place type this index does not list. Constituency vote counts reach below
// the country, but on 165 seats, not on any of the 838 places compared here;
// counting them would add a column of dashes.
const typeOf = new Map(places.map((p) => [p.place_id, p.place_type]));
const subNational = new Set();
for (const o of observations) {
  if (o.value_numeric === null || !o.place_id) continue;
  const type = typeOf.get(o.place_id) ?? "country";
  if (type !== "country" && COMPARABLE.has(type)) {
    subNational.add(o.indicator_id);
  }
}

const unitById = new Map(units.map((u) => [u.unit_id, u]));
const measures = indicators
  .filter((i) => subNational.has(i.indicator_id) && !PARTITIONS.has(i.indicator_id))
  .map((i) => {
    const unit = unitById.get(i.default_unit_id);
    return {
      id: i.indicator_id,
      label: i.short_name_en || i.name_en,
      name: i.name_en,
      unitId: i.default_unit_id,
      unitName: unit?.name_en ?? null,
      unitKind: unit?.unit_kind ?? null,
      unitSymbol: unit?.symbol ?? null,
      // A rate cannot be summed across places. The panel states this rather
      // than offering a total a reader would otherwise compute themselves.
      additive: Boolean(i.is_additive),
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label));

const measureIndex = new Map(measures.map((m, i) => [m.id, i]));

/* --------------------------------------------------------------- values */

/**
 * One value per place per measure: the aggregate, at the latest period.
 *
 * Mirrors pickAggregate's rule rather than re-deriving it loosely: a row is
 * the whole when every dimension it declares is a total, or when a specific
 * member's dimension takes only one value across the rows in scope -- which is
 * how a local government publishes census population as
 * `residence_type=household`. A dimension that varies cannot be collapsed by
 * picking one of its members.
 */
function aggregateOf(rows) {
  const seen = new Map();
  for (const r of rows) {
    if (r.dimension_key === "none") continue;
    for (const part of r.dimension_key.split("|")) {
      const dim = part.slice(0, part.indexOf("="));
      const set = seen.get(dim) ?? new Set();
      set.add(part.slice(dim.length + 1));
      seen.set(dim, set);
    }
  }
  const specific = (key) =>
    key === "none" ? [] : key.split("|").filter((p) => !p.endsWith("=all"));
  const varies = (part) => (seen.get(part.slice(0, part.indexOf("=")))?.size ?? 1) > 1;

  const candidates = rows.filter((r) => !specific(r.dimension_key).some(varies));
  if (!candidates.length) return null;

  /*
    Enumerations before projections, and only then the latest.

    Taking the latest period first is the obvious ordering and it is wrong
    here. Nepal is the only place with a 2023 UNFPA projection alongside the
    2021 census, so a latest-first rule gave the country 30.9M while all 837
    places below it carried the 2021 count -- a comparison silently spanning
    two reference periods, which is the single hazard this platform is most
    exposed to. Same rule as pickHeadline in lib/format.ts: the census is the
    answer, a projection for a later date is context.
  */
  const rank = { actual: 0, provisional: 1, estimate: 2, projection: 3, forecast: 4 };
  const year = (r) => Number(r.period_start.slice(0, 4));
  const best = [...candidates].sort(
    (a, b) => (rank[a.status] ?? 5) - (rank[b.status] ?? 5) || year(b) - year(a),
  )[0];

  const current = candidates.filter(
    (r) => r.status === best.status && year(r) === year(best),
  );
  return [...current].sort(
    (a, b) =>
      specific(a.dimension_key).length - specific(b.dimension_key).length ||
      a.dimension_key.localeCompare(b.dimension_key),
  )[0];
}

const rowsFor = new Map();
for (const o of observations) {
  if (!o.place_id || o.value_numeric === null) continue;
  if (!measureIndex.has(o.indicator_id)) continue;
  // A pipe, not a control character: place ids are `pl_<hex>` and indicator
  // ids are snake_case, so neither can contain one. An earlier version used a
  // literal NUL, which works in JS and makes git treat the file as binary.
  const key = `${o.place_id}|${o.indicator_id}`;
  const list = rowsFor.get(key);
  if (list) list.push(o);
  else rowsFor.set(key, [o]);
}

const aliasesById = publishedAliases(byId, placeNames);
const out = [];
const peers = { district: [], local: [] };
let periodMin = Infinity;
let periodMax = -Infinity;

for (const place of places) {
  if (!COMPARABLE.has(place.place_type)) continue;

  const values = new Array(measures.length).fill(null);
  let any = false;
  for (const m of measures) {
    const rows = rowsFor.get(`${place.place_id}|${m.id}`);
    if (!rows) continue;
    const pick = aggregateOf(rows);
    if (!pick) continue;
    values[measureIndex.get(m.id)] = pick.value_numeric;
    any = true;
    const year = Number(pick.period_start.slice(0, 4));
    if (year < periodMin) periodMin = year;
    if (year > periodMax) periodMax = year;
  }
  if (!any) continue;

  const row = [
    pathOf(place),
    place.name_en,
    place.name_ne ?? null,
    place.place_type,
    ancestorPaths(place),
    values,
  ];
  // Alternative spellings a source publishes, on the few rows that have one,
  // so "Chitwan" finds Chitawan here exactly as it does in site search. See
  // publishedAliases for what counts and why nothing is guessed.
  const aliases = aliasesById.get(place.place_id);
  if (aliases?.length) row.push(aliases);
  out.push(row);
  if (!["country", "province"].includes(place.place_type)) {
    const level = place.place_type === "district" ? "district" : "local";
    const value = (id) => values[measureIndex.get(id)];
    peers[level].push([
      place.place_id,
      place.name_en,
      value("population"),
      value("households"),
      value("literacy_rate"),
    ]);
  }
}

out.sort((a, b) => a[1].localeCompare(b[1]));

const payload = {
  generated_at: new Date().toISOString(),
  period: periodMin === periodMax ? String(periodMin) : `${periodMin}–${periodMax}`,
  // [path, name, nameNe, type, ancestorPaths, values, aliases?]
  columns: ["path", "name", "name_ne", "type", "ancestors", "values", "aliases"],
  measures,
  places: out,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(payload));

const bytes = fs.statSync(OUT).size;
console.log(
  `[compare-index] ${out.length} places × ${measures.length} measures ` +
    `(${(bytes / 1024).toFixed(0)} KB)`,
);

// The count this platform is most exposed to getting quietly wrong. A compare
// index that silently lost the local governments would still look fine.
const localTypes = new Set([
  "municipality",
  "rural_municipality",
  "metropolitan",
  "sub_metropolitan",
]);
const locals = out.filter((r) => localTypes.has(r[3])).length;
if (locals !== 753) {
  throw new Error(`[compare-index] ${locals} local governments, expected 753`);
}
if (out.filter((r) => r[3] === "district").length !== 77) {
  throw new Error("[compare-index] expected 77 districts");
}
if (out.filter((r) => r[3] === "province").length !== 7) {
  throw new Error("[compare-index] expected 7 provinces");
}

// Shared chart inputs, bundled on demand. No public JSON endpoints.
for (const [level, rows] of Object.entries(peers)) {
  if (
    rows.length !== (level === "district" ? 77 : 753) ||
    rows.some((r) => !r.slice(2).every(Number.isFinite) || r[3] <= 0)
  ) {
    throw new Error("Incomplete peer chart data for " + level);
  }
  fs.writeFileSync(path.join(path.dirname(OUT), level + ".json"), JSON.stringify(rows));
}

const profiles = profileMeasures(
  observations,
  places.filter((p) => p.is_current && COMPARABLE.has(p.place_type)),
  byId,
  aliasesById,
);
if (profiles.length !== 838) throw new Error("Incomplete profile comparisons");
fs.writeFileSync(
  path.join(path.dirname(OUT), "profile-measures.json"),
  JSON.stringify(profiles),
);
writeProfileTables(
  path.join(path.dirname(OUT), "profiles"),
  profiles.filter((p) => p.level >= 2),
  allObservations,
  await read("dimension_members.parquet"),
  await read("datasets.parquet"),
  HELD_INDICATORS,
);

writeGroupTables(
  path.join(path.dirname(OUT), "groups"),
  profiles,
  allObservations,
  await read("dimension_members.parquet"),
);
writeCompareTopics(
  path.dirname(OUT),
  profiles,
  allObservations,
  await read("datasets.parquet"),
);
const breakdowns = writeBreakdowns(
  path.join(path.dirname(OUT), "breakdowns"),
  places.filter((p) => p.is_current && COMPARABLE.has(p.place_type)),
  places.filter((p) => p.place_type === "electoral_constituency"),
  await read("dimension_members.parquet"),
  allObservations,
);

writeExplorer(
  path.dirname(OUT),
  profiles,
  byId,
  pathOf,
  out,
  measureIndex,
  allObservations,
  await read("datasets.parquet"),
  breakdowns,
  await read("observation_intervals.parquet"),
);
writeLeads(path.dirname(OUT), profiles, breakdowns);
writeWards(
  path.join(path.dirname(OUT), "wards"),
  places,
  allObservations,
  await read("ward_observations.parquet"),
);
writeRankings(
  path.join(path.dirname(OUT), "rankings"),
  places,
  allObservations,
  await read("dimension_members.parquet"),
  aliasesById,
);

// The approved map paths contain no measures. Validate their geographic join
// before rendering so a slug change cannot silently drop or mislabel a region.
for (const [level, name] of [
  [2, "districts"],
  [3, "locals"],
]) {
  const file = path.join(process.cwd(), "lib", "atlas", name + ".json");
  const shapes = JSON.parse(fs.readFileSync(file, "utf8"));
  const paths = places
    .filter(
      (p) =>
        p.is_current && COMPARABLE.has(p.place_type) && Number(p.admin_level) === level,
    )
    .map(pathOf);
  if (paths.length !== Object.keys(shapes).length || paths.some((p) => !shapes[p]?.d)) {
    throw new Error("Atlas boundaries no longer match " + name);
  }
}
