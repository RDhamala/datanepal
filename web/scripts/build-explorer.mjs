// Keep the homepage on the same selected aggregates as Compare. The web-only
// release job has Node and the committed exports, but no warehouse or Python.
import fs from "node:fs";
import path from "node:path";

function previousCensus() {
  const text = fs.readFileSync("../quality/census_social.csv", "utf8").trimEnd();
  // The checked-in crosswalk is unquoted. Fail closed on a dialect change.
  if (text.includes('"')) throw new Error("Review census crosswalk quoting");
  const [header, ...rows] = text.split(/\r?\n/).map((line) => line.split(","));
  const old = new Map();
  for (const row of rows) {
    const key = row[header.indexOf("pcode")];
    if (!key || old.has(key) || row.length !== header.length) {
      throw new Error("Invalid census crosswalk at " + key);
    }
    const read = (field) => {
      const value = row[header.indexOf(field)];
      if (!/^\d+$/.test(value)) throw new Error("Invalid " + field + " in " + key);
      return Number(value);
    };
    const literate = read("literate");
    const aged = read("aged_5plus");
    if (!aged || literate > aged) throw new Error("Invalid literacy in " + key);
    old.set(key, {
      name: row[header.indexOf("display_name")],
      population: read("population"),
      institutions: read("institution_population"),
      values: [100 * literate / aged, read("households"), read("abroad"), aged, literate],
    });
  }
  return old;
}

export function writeExplorer(dir, profiles, byId, pathOf, compare, measures, observations, datasets, breakdowns, intervals) {
  const old = previousCensus();
  const fiscal = new Map();
  const sources = {};
  for (const d of datasets) {
    if (["mof-intergovernmental-transfers", "fcgo-consolidated-financial-statements",
      "nrb-cpi", "nrb-provincial-gdp", "nso-poverty-2023"].includes(d.dataset_id)) {
      sources[d.dataset_id] = [d.publisher_name_en, d.url || d.publisher_homepage];
    }
  }
  fs.writeFileSync(path.join(dir, "home-sources.json"), JSON.stringify(sources));
  // A poverty rate travels with its likely range or not at all (ADR-0017).
  const ranges = new Map(intervals.map((i) => [i.observation_id, i]));
  const poverty = new Map();
  const cents = (n) => Math.round(100 * n) / 100;
  for (const o of observations) {
    if (o.indicator_id !== "poverty_rate") continue;
    const range = ranges.get(o.observation_id);
    const cells = [o.value_numeric, range?.lower_95, range?.upper_95].map(cents);
    if (poverty.has(o.place_id) || !cells.every(Number.isFinite) ||
        !o.period_start.startsWith("2022-") || o.status !== "estimate")
      throw new Error("Invalid poverty estimate for " + o.place_id);
    poverty.set(o.place_id, cells);
  }
  for (const row of observations) {
    if (row.period_type !== "fiscal_year" || !Number.isFinite(row.value_numeric)) continue;
    const id = row.indicator_id;
    const grant = id === "federal_transfers_to_local_governments" &&
      row.status === "allocation" && row.dimension_key === "expenditure_class=all|grant_type=all";
    const spent = id === "local_government_expenditure" && row.status === "actual";
    const gdp = id === "gdp_current_npr";
    const cpi = id === "cpi_inflation_fiscal_year" &&
      (row.dimension_key === "none" || row.dimension_key.split("|").every(x => x.endsWith("=all")));
    if (!grant && !spent && !gdp && !cpi) continue;
    const key = row.place_id;
    const years = fiscal.get(key) ?? [];
    const year = Number(row.period_start.slice(0,4));
    if (years.some(y => y.id === id && y.year === year)) throw new Error("Duplicate " + id);
    years.push({ id, year, value: row.value_numeric, status: row.status, dataset: row.dataset_id });
    fiscal.set(key, years);
  }
  // One entry per series, not per year: the same words on every row, and paisa
  // on sums shown in billions, were 2 KB of the homepage's script.
  const series = (rows) =>
    [...new Set(rows.map((r) => r.id))].map((id) => {
      const years = rows.filter((r) => r.id === id).sort((a, b) => a.year - b.year);
      const [{ year: from, status, dataset }] = years;
      const settled = years.filter((r) => r.status === status).length;
      if (years.some((r, i) => r.year !== from + i || r.dataset !== dataset ||
          r.status !== (i < settled ? status : "provisional")))
        throw new Error("Gap or mixed status in " + id);
      return { id, dataset, status, from, settled,
        values: years.map((r) => id === "cpi_inflation_fiscal_year" ? r.value : Math.round(r.value)) };
    });
  // Fifteen digits of a rate shown to one decimal were 4 KB of the homepage's
  // script. Six decimals carry every figure and difference the pages print.
  const trim = (n) => {
    const short = Number(n.toFixed(6));
    if (short.toFixed(1) !== n.toFixed(1)) throw new Error("Rounding changes " + n);
    return short;
  };
  const { places: school } = JSON.parse(
    fs.readFileSync(path.join(dir, "groups", "school-attendance.json"), "utf8"));
  const current = new Map(compare.map((r) => [r[0], r[5]]));
  const rows = profiles.map((profile) => {
    const p = byId.get(profile.id);
    if (!poverty.has(p.place_id)) throw new Error("No poverty estimate for " + p.slug);
    const prior = old.get(p.ocha_pcode);
    if (!prior || prior.name !== p.name_en) throw new Error("Unmapped " + p.place_id);
    const route = pathOf(p);
    const count = (id) => current.get(route)[measures.get(id)];
    const v = profile.values;
    const rate = (key) => 100 * v[key][0] / v[key][1];
    const values = [
      rate("literacy"), count("households"), count("absent_population_abroad"),
      v.literacy[1], v.literacy[0], count("population"), rate("female"), rate("male"),
      rate("water"), rate("internet"), rate("lighting"), rate("toilet"), rate("wood"),
      rate("disability"), rate("work"), rate("abroad"),
    ];
    if (!values.every(Number.isFinite)) throw new Error("Missing census measure for " + route);
    if (prior.population < prior.values[3] || !Number.isSafeInteger(values[5]) || values[5] <= 0)
      throw new Error("Invalid census population for " + route);
    return {
      id: p.place_id, name: p.name_en, path: route, level: p.admin_level,
      finance: series(fiscal.get(p.place_id) ?? []),
      parent: p.parent_place_id, values: values.map(trim), poverty: poverty.get(p.place_id),
      prior: [...prior.values, prior.population].map(trim),
      // Headline totals for the tables outside the positional census list.
      education: breakdowns[p.place_id].education.reduce((n, [all]) => n + all, 0),
      workers: v.farm[1],
      children: school[p.place_id].reduce((n, x, i) => (i % 3 === 1 ? n + x : n), 0),
      seats: breakdowns[p.place_id].seats?.length ?? 0,
    };
  });
  // Money is shared across people in households, the only residents a local
  // government reports. Higher levels add up their own local governments.
  for (const row of rows)
    row.residents = row.level === 3 ? row.values[5]
      : rows.filter((r) => r.level === 3 && (row.level === 0 || r.path.startsWith(row.path + "/")))
        .reduce((n, r) => n + r.values[5], 0);
  if (rows.find((r) => r.level === 0).residents !== 28925480)
    throw new Error("Household population does not match the 2021 census");
  if (old.size !== rows.length || new Set(rows.map((r) => r.path)).size !== 838) {
    throw new Error("Incomplete homepage geography");
  }
  // Local totals exclude institutional residents. Check the district controls
  // before exposing the 2011 denominator on the later geographic boundaries.
  for (const district of rows.filter(r => r.level === 2)) {
    const baseline = old.get(byId.get(district.id).ocha_pcode);
    const localTotal = rows.filter(r => r.parent === district.id)
      .reduce((sum, r) => sum + r.prior[5], 0);
    if (localTotal + baseline.institutions !== baseline.population)
      throw new Error("2011 population mismatch for " + district.path);
  }
  for (const local of [false, true]) {
    fs.writeFileSync(
      path.join(dir, local ? "home-local.json" : "home.json"),
      JSON.stringify(rows.filter((r) => (r.level === 3) === local)),
    );
  }
  // One district's local governments and their outlines, in the file that
  // already holds that district's chart tables. A place page needs no others,
  // and used to download all 753 to draw one district.
  const outlines = JSON.parse(fs.readFileSync("lib/atlas/locals.json", "utf8"));
  let written = 0;
  for (const district of rows.filter((r) => r.level === 2)) {
    const places = rows.filter((r) => r.parent === district.id);
    if (!places.length || places.some((p) => !outlines[p.path]?.d))
      throw new Error("Missing local outline in " + district.path);
    written += places.length;
    const shapes = Object.fromEntries(places.map((p) => [p.path, outlines[p.path]]));
    const file = path.join(dir, "breakdowns", district.id + ".json");
    const tables = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...tables, nearby: { places, shapes } }));
  }
  if (written !== 753) throw new Error("Expected 753 local governments, wrote " + written);
}

// The largest group in each table that has no single figure of its own, in the
// order of `leadIds` in lib/leads.ts. The list beside the reader used to give
// the population against all of them, which said nothing about any. Two private
// files, loaded after the page: [position in names, percent] for each table.
export function writeLeads(dir, profiles, breakdowns) {
  const { education } = JSON.parse(fs.readFileSync("lib/breakdown-groups.json", "utf8"));
  const tables = ["religion", "mother-tongue", "caste-ethnicity", "industry", "school-attendance"].map((file) =>
    JSON.parse(fs.readFileSync(path.join(dir, "groups", file + ".json"), "utf8")));
  const remainder = new Set(["Others", "Other", "Not stated"]);
  const leading = (rows) => {
    const all = rows.reduce((sum, row) => sum + row[1], 0);
    const [name, n] = rows.filter(([label]) => !remainder.has(label))
      .reduce((best, row) => (row[1] > best[1] ? row : best));
    if (!name || !(n > 0) || n > all) throw new Error("No leading group");
    return [name, n / all];
  };
  for (const local of [false, true]) {
    const names = [];
    const places = {};
    for (const { id, level } of profiles) {
      if ((level === 3) !== local) continue;
      const { ages, education: levels } = breakdowns[id];
      const women = ages.reduce((n, [, w]) => n + w, 0);
      const all = ages.reduce((n, [m, w]) => n + m + w, 0);
      places[id] = [
        ["Women", women / all],
        ...tables.map(({ names: labels, places: groups }) =>
          leading(groups[id].flatMap((g, i) => (i % 3 ? [] : [[labels[g], groups[id][i + 1]]])))),
        leading(education.members.map(([, label], i) => [label, levels[i][0]])),
      ].flatMap(([name, share]) => {
        if (!names.includes(name)) names.push(name);
        return [names.indexOf(name), Number((100 * share).toFixed(1))];
      });
    }
    if (Object.keys(places).length !== (local ? 753 : 85)) throw new Error("Incomplete leads");
    fs.writeFileSync(path.join(dir, local ? "leads-local.json" : "leads.json"),
      JSON.stringify({ names, places }));
  }
}
