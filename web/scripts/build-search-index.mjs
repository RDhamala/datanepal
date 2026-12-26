/**
 * Build the search index from published data.
 *
 * Runs before `next build`, reading the same Parquet the pages read and writing
 * public/search-index.json.
 *
 * Why a hand-rolled index rather than Pagefind: Pagefind indexes rendered HTML,
 * which for this site means indexing 100 pages of chrome and prose to find
 * entities we already have as structured records. A direct index of places,
 * topics, indicators and datasets is smaller, ranks better (a place is a place,
 * not a bag of words), and needs no extra build tooling. It also covers the 753
 * local units, which have no pages of their own and so would be invisible to an
 * HTML crawler.
 *
 * The index is fetched lazily on first interaction with the search box, so it
 * costs nothing on initial page load.
 */

import fs from "node:fs";
import path from "node:path";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { heldIds, idsWith, readSite } from "./build-registry.mjs";
import { publishedAliases, TYPE_CODE } from "../lib/search-normalize.mjs";

const DIST = path.join(process.cwd(), "..", "publish", "dist");
const OUT = path.join(process.cwd(), "public", "search-index.json");

async function read(file) {
  const full = path.join(DIST, file);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing ${file}. Run \`python -m publish.export\` first.`);
  }
  const rows = await parquetReadObjects({ file: await asyncBufferFromFile(full) });
  return rows.map((r) => {
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === "bigint") r[k] = Number(v);
      else if (v instanceof Date) r[k] = v.toISOString().slice(0, 10);
    }
    return r;
  });
}

// Held from reader pages until every displayed period goes through
// formatPeriod (ADR-0011); kept in step with lib/data.ts by data.test.ts. An
// indicator whose every observation is held has no page, so no entry either.
const HELD_PERIOD_TYPES = new Set([
  "fiscal_year",
  "fiscal_year_to_date",
  "month",
  "multi_year",
  "season",
]);
const site = readSite();
const OWN_VIEW_DATASETS = new Set(idsWith(site.datasets, "ownView"));
const HELD_INDICATORS = new Set(heldIds(site.indicators));
const isHeld = (o) =>
  HELD_PERIOD_TYPES.has(o.period_type) ||
  OWN_VIEW_DATASETS.has(o.dataset_id) ||
  HELD_INDICATORS.has(o.indicator_id);
// Held indicators that do have a page, drawn by a renderer of their own (the
// budget from budgetFor, provincial GDP from gdpFor).
const OWN_VIEW_INDICATORS = new Set(idsWith(site.indicators, "ownView"));

const LOCAL_TYPES = new Set([
  "metropolitan",
  "sub_metropolitan",
  "municipality",
  "rural_municipality",
]);

/*
  Sections of a place page a "place + measure" query may land on, in bit order
  for the `s` mask each place carries. Ids are the anchors PlaceProfile emits;
  labels are what its section navigation calls them.

  Each section's presence is decided by the observations that make
  PlaceProfile render it, read from the same Parquet -- a mask that said
  "education" for a place whose page has no #education would send a reader to
  the top of the page with no explanation. search-index.test.ts holds the mask
  against the built HTML when out/ exists, and SECTION_IDS here is kept in step
  with SECTIONS in lib/search-match.ts by the same test file.
*/
const SECTION_IDS = [
  "population",
  "education",
  "households",
  "work",
  "abroad",
  "economy",
  "budget",
  "poverty",
  "health",
  "disasters",
  "rainfall",
];
const AMENITY_INDICATORS = new Set([
  "households_by_drinking_water",
  "households_by_cooking_fuel",
  "households_by_lighting",
  "households_by_toilet",
]);
/** Which section a place's observation of this indicator turns on. */
function sectionTurnedOnBy(o, placeType) {
  switch (o.indicator_id) {
    case "population":
      return "population";
    case "literacy_rate":
      return "education";
    case "population_by_economic_activity":
      return "work";
    case "absent_population_abroad":
    case "absent_population_by_country":
    case "absent_population_by_reason":
      return "abroad";
    case "gdp_current_npr":
      // Provinces only: Nepal's page covers the economy in its national topics.
      return placeType === "province" ? "economy" : null;
    case "health_facilities":
      return "health";
    case "poverty_rate":
      return "poverty";
    case "rainfall_annual":
      return "rainfall";
    case "federal_transfers_to_local_governments":
      // budgetFor() needs an allocation row; a release alone draws nothing.
      return o.status === "allocation" ? "budget" : null;
    default:
      return AMENITY_INDICATORS.has(o.indicator_id) ? "households" : null;
  }
}

/*
  Where a reader asking for a measure is sent on a place page. Only measures
  whose section is about that measure are listed; anything else is answered by
  its indicator page, never by the nearest-sounding section.
*/
const INDICATOR_SECTION = {
  population: "population",
  population_by_disability: "population",
  population_by_religion: "population",
  population_by_mother_tongue: "population",
  population_by_caste_ethnicity: "population",
  households: "households",
  households_by_drinking_water: "households",
  households_by_cooking_fuel: "households",
  households_by_lighting: "households",
  households_by_toilet: "households",
  households_by_female_property: "households",
  literacy_rate: "education",
  literate_population: "education",
  population_5plus: "education",
  population_by_education_level: "education",
  population_by_school_attendance: "education",
  population_by_economic_activity: "work",
  population_by_industry: "work",
  population_by_employment_status: "work",
  absent_population_abroad: "abroad",
  gdp_current_npr: "economy",
  health_facilities: "health",
  poverty_rate: "poverty",
  disaster_deaths: "disasters",
  rainfall_annual: "rainfall",
  federal_transfers_to_local_governments: "budget",
  local_government_expenditure: "budget",
};
const TOPIC_SECTION = {
  population: "population",
  education: "education",
  labour: "work",
  economy: "economy",
  government: "budget",
};

/** Levels an indicator is published at, as letters: n p d l. */
const LEVEL_LETTER = {
  country: "n",
  province: "p",
  district: "d",
  metropolitan: "l",
  sub_metropolitan: "l",
  municipality: "l",
  rural_municipality: "l",
};

const [places, topics, allIndicators, observations, placeNames, manifest] =
  await Promise.all([
    read("places.parquet"),
    read("topics.parquet"),
    read("indicators.parquet"),
    read("observations.parquet"),
    read("place_names.parquet"),
    Promise.resolve(
      JSON.parse(fs.readFileSync(path.join(DIST, "manifest.json"), "utf8")),
    ),
  ]);
const heldOnly = new Set();
const shownIds = new Set();
for (const o of observations) {
  (isHeld(o) ? heldOnly : shownIds).add(o.indicator_id);
}
/*
  National fiscal-year series, found by the rule nationalFiscalSeries in
  lib/data.ts applies: every observation a fiscal year for Nepal itself, and
  no renderer of its own already. They have a page (FiscalSeriesProfile), so
  they have an entry; data.test.ts checks this index lists what data.ts does.
*/
const HELD_DATASETS = new Set(idsWith(site.datasets, "held"));
const countryId = places.find((p) => p.place_type === "country")?.place_id;
const fiscalOnly = new Set();
const notFiscal = new Set();
for (const o of observations) {
  if (HELD_DATASETS.has(o.dataset_id)) continue;
  if (o.period_type === "fiscal_year_to_date" && o.place_id === countryId) continue;
  const national = o.period_type === "fiscal_year" && o.place_id === countryId;
  (national ? fiscalOnly : notFiscal).add(o.indicator_id);
}
const FISCAL_SERIES = new Set(
  [...fiscalOnly].filter((id) => !notFiscal.has(id) && !OWN_VIEW_INDICATORS.has(id)),
);
const indicators = allIndicators.filter(
  (i) =>
    shownIds.has(i.indicator_id) ||
    !heldOnly.has(i.indicator_id) ||
    OWN_VIEW_INDICATORS.has(i.indicator_id) ||
    FISCAL_SERIES.has(i.indicator_id),
);

const byId = new Map(places.map((p) => [p.place_id, p]));

/* Sections per place, and levels per indicator, from the observations. */
const sectionsOf = new Map();
const levelsOf = new Map();
for (const o of observations) {
  if (!o.place_id || o.value_numeric === null) continue;
  const type = byId.get(o.place_id)?.place_type;
  const letter = LEVEL_LETTER[type];
  if (!letter) continue;
  // The budget is a fiscal-year series drawn by its own renderer, so the
  // reader-page hold on fiscal years does not apply to it (OWN_VIEW_INDICATORS).
  const held =
    isHeld(o) &&
    !OWN_VIEW_INDICATORS.has(o.indicator_id) &&
    !FISCAL_SERIES.has(o.indicator_id);
  if (held) continue;
  const levels = levelsOf.get(o.indicator_id) ?? new Set();
  levels.add(letter);
  levelsOf.set(o.indicator_id, levels);
  const section = sectionTurnedOnBy(o, type);
  if (section) {
    const set = sectionsOf.get(o.place_id) ?? new Set();
    set.add(section);
    sectionsOf.set(o.place_id, set);
  }
}
const maskOf = (placeId) => {
  const set = sectionsOf.get(placeId);
  if (!set) return 0;
  // Every place page has this one: where nothing is recorded, it says so.
  set.add("disasters");
  return SECTION_IDS.reduce((m, id, i) => (set.has(id) ? m | (1 << i) : m), 0);
};

// Alternative spellings a source publishes, never generated. See
// publishedAliases in lib/search-normalize.mjs for what is kept and why.
const aliasesOf = publishedAliases(byId, placeNames);

// The reviewed abbreviations the maps print (lib/maplabels.ts), keyed on the
// exact name, so both Kathmandus answer to KTM. They are the site's own
// labels, not a source's spelling, so they ride in `l`, apart from `a`.
const MAP_LABELS = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib", "map-short-names.json"), "utf8"),
);

/*
  How many wards each local government's Wards section lists, so "Budhanilkhantha
  ward 3" can be sent to that table and "ward 30" told there is no such ward.
  Wards are numbered from 1 without gaps; anything else fails the build rather
  than letting search vouch for a ward the table does not show.
*/
const wardNumbers = new Map();
for (const p of places) {
  if (p.place_type !== "ward") continue;
  const n = /^ward-(\d+)$/.exec(p.slug)?.[1];
  if (!n) throw new Error(`Ward ${p.place_id} has slug ${p.slug}`);
  const list = wardNumbers.get(p.parent_place_id) ?? [];
  list.push(Number(n));
  wardNumbers.set(p.parent_place_id, list);
}
const wardCount = new Map();
for (const [parent, list] of wardNumbers) {
  list.sort((a, b) => a - b);
  if (list.some((n, i) => n !== i + 1))
    throw new Error(`Wards of ${parent} are not numbered 1 to ${list.length}`);
  wardCount.set(parent, list.length);
}

const entries = [];

// --- places -------------------------------------------------------------
/*
  The context line of a place is its parents' names: "Humla, Karnali" for a
  local government, "Karnali" for a district. The search box words them as
  "Humla District, Karnali Province" and shows the type (`y`, one letter, see
  TYPE_CODE) as the result's label, so two places called Kathmandu read as a
  district and a metropolitan city at a glance, and four called Madi as four
  different paths.
*/
for (const p of places) {
  let href = null;
  let context = "";

  if (p.place_type === "country") {
    href = "/";
  } else if (p.place_type === "province") {
    href = `/np/${p.slug}/`;
  } else if (p.place_type === "district") {
    const prov = p.parent_place_id ? byId.get(p.parent_place_id) : null;
    if (prov) {
      href = `/np/${prov.slug}/${p.slug}/`;
      context = prov.name_en;
    }
  } else if (LOCAL_TYPES.has(p.place_type)) {
    // These have their own pages now. Until they did, search pointed at the
    // district and an anchor -- useful, but it meant the 753 places closest to
    // where public money is spent had no destination of their own.
    const district = p.parent_place_id ? byId.get(p.parent_place_id) : null;
    const prov = district?.parent_place_id ? byId.get(district.parent_place_id) : null;
    if (district && prov) {
      href = `/np/${prov.slug}/${district.slug}/${p.slug}/`;
      context = `${district.name_en}, ${prov.name_en}`;
    }
  }

  if (!href) continue;
  const entry = {
    k: "place",
    t: p.name_en,
    n: p.name_ne || null,
    c: context,
    h: href,
    y: TYPE_CODE[p.place_type],
  };
  const aliases = aliasesOf.get(p.place_id);
  if (aliases?.length) entry.a = aliases;
  if (MAP_LABELS[p.name_en]) entry.l = MAP_LABELS[p.name_en];
  if (LOCAL_TYPES.has(p.place_type)) {
    const wards = wardCount.get(p.place_id);
    if (!wards) throw new Error(`${p.name_en} (${p.place_id}) has no wards`);
    entry.r = wards;
  }
  entry.s = maskOf(p.place_id);
  entries.push(entry);
}

// --- topics -------------------------------------------------------------
// The kind is shown as each result's label, so context lines no longer repeat
// it ("Topic · 4 indicators" read "Topic" twice on one row).
for (const t of topics) {
  if (t.status !== "live" || t.observation_count === 0) continue;
  const entry = {
    k: "topic",
    t: t.name_en,
    n: t.name_ne || null,
    c: `${t.indicator_count} indicator${t.indicator_count === 1 ? "" : "s"}`,
    h: `/topics/${t.slug}/`,
  };
  if (TOPIC_SECTION[t.topic_id]) entry.x = TOPIC_SECTION[t.topic_id];
  entries.push(entry);
}

// --- indicators ---------------------------------------------------------
/*
  `v` is the levels an indicator is published at, so a reader asking for
  "Simkot GDP per capita" is told the figure exists for Nepal as a whole, not
  for Simkot, rather than being sent to a page that has no such number on it.
*/
const topicName = new Map(topics.map((t) => [t.topic_id, t.name_en]));
for (const i of indicators) {
  const entry = {
    k: "indicator",
    t: i.name_en,
    n: i.name_ne || null,
    c: topicName.get(i.topic_id) ?? "",
    h: `/indicators/${i.indicator_id.replace(/_/g, "-")}/`,
  };
  if (INDICATOR_SECTION[i.indicator_id]) entry.x = INDICATOR_SECTION[i.indicator_id];
  const levels = levelsOf.get(i.indicator_id);
  entry.v = "npdl"
    .split("")
    .filter((l) => levels?.has(l))
    .join("");
  entries.push(entry);
}

// --- datasets -----------------------------------------------------------
// Each points at its own entry in the catalogue, which carries the dataset id
// as its element id.
for (const s of manifest.sources) {
  entries.push({
    k: "dataset",
    t: s.title,
    n: null,
    c: s.publisher,
    h: `/datasets/#${s.dataset_id}`,
  });
}

// Deduplicate on (kind, title, href): two districts can share a name, but the
// same entity should not appear twice.
const seen = new Set();
const deduped = entries.filter((e) => {
  const key = `${e.k}|${e.t}|${e.h}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

/*
  Sections are nearly always the same for every place of a type -- today all
  753 local governments have the same eight -- so each type's most common mask
  is stated once and a place carries `s` only where it differs.
*/
const maskCounts = new Map();
for (const e of deduped) {
  if (e.k !== "place") continue;
  const byMask = maskCounts.get(e.y) ?? new Map();
  byMask.set(e.s, (byMask.get(e.s) ?? 0) + 1);
  maskCounts.set(e.y, byMask);
}
const defaults = Object.fromEntries(
  [...maskCounts].map(([y, byMask]) => [
    y,
    [...byMask].sort((a, b) => b[1] - a[1])[0][0],
  ]),
);
for (const e of deduped) {
  if (e.k === "place" && e.s === defaults[e.y]) delete e.s;
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
// { sections, defaults, entries }. Search.tsx still accepts the bare array
// this used to be, in case a cached copy outlives a deploy.
// Everyday words ride in the index rather than the page's own JavaScript,
// so a dataset's search words cost nothing until someone searches
// (lib/search-aliases.ts).
const words = [
  ...JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "generated", "aliases.json"), "utf8"),
  ),
  ...JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "lib", "search-words.json"), "utf8"),
  ),
];
fs.writeFileSync(
  OUT,
  JSON.stringify({ sections: SECTION_IDS, defaults, entries: deduped, w: words }),
);

const bytes = fs.statSync(OUT).size;
const counts = deduped.reduce((acc, e) => ({ ...acc, [e.k]: (acc[e.k] ?? 0) + 1 }), {});
console.log(
  `[search-index] ${deduped.length} entries (${(bytes / 1024).toFixed(0)} KB) —`,
  Object.entries(counts)
    .map(([k, n]) => `${n} ${k}`)
    .join(", "),
);
