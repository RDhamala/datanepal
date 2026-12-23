// The newer topics on /compare/ that no homepage file carries: disasters,
// rainfall, health facilities, women's property and employees. Two private
// files, one for Nepal, provinces and districts and one for local governments,
// loaded only by the comparison page. Religion, mother tongue, caste and
// industry come from group-tables.mjs, and poverty from home.json.
import fs from "node:fs";
import path from "node:path";

const COUNTS = {
  disaster_incidents: 0,
  disaster_deaths: 1,
  disaster_injuries: 2,
  disaster_houses_destroyed: 3,
};
const YEARS = [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
// Local governments have one published total, for these years (ADR-0018).
// Beside one, a district is added up over the same years.
const LOCAL_YEARS = 5;
const WORK = "population_by_employment_status/employment_status=";
const HEALTH = [
  ["primary_care", "government"],
  ["hospital", "government"],
  ["all", "government"],
  ["all", "all"],
];
const SOURCES = ["bipad-incidents", "mohp-nhfr", "wfp-rainfall-npl"];
const round = (n) => Math.round(100 * n) / 100;

export function writeCompareTopics(dir, profiles, observations, datasets) {
  const cells = new Map();
  const wanted = new Set([
    ...Object.keys(COUNTS),
    "health_facilities",
    "rainfall_normal",
    "rainfall_monsoon",
    "population_by_employment_status",
  ]);
  let reading = "";
  let monsoon = 0;
  for (const o of observations) {
    if (!wanted.has(o.indicator_id)) continue;
    const from = o.period_start.slice(0, 4);
    const to = o.period_end.slice(0, 4);
    let period = "";
    if (o.indicator_id in COUNTS) period = "/" + from + "-" + to;
    if (o.indicator_id === "rainfall_monsoon") {
      period = "/" + from;
      monsoon = Math.max(monsoon, Number(from));
    }
    if (o.indicator_id === "health_facilities") {
      period = "/" + o.period_start;
      if (o.period_start > reading) reading = o.period_start;
    }
    const key = o.place_id + "/" + o.indicator_id + "/" + o.dimension_key + period;
    if (cells.has(key) || !Number.isFinite(o.value_numeric) || o.value_numeric < 0)
      throw new Error("Invalid comparison cell " + key);
    cells.set(key, o.value_numeric);
  }

  const rows = profiles.map(({ id, level, values }) => {
    const read = (key) => {
      const value = cells.get(id + "/" + key);
      if (value === undefined) throw new Error("Missing comparison figure " + id + "/" + key);
      return value;
    };
    const local = level === 3;
    const disaster = (period) =>
      Object.keys(COUNTS).map((k) => read(k + "/hazard=all/" + period));
    const add = (years) =>
      years.map((y) => disaster(y + "-" + y))
        .reduce((sum, row) => sum.map((n, i) => n + row[i]));
    // Six local governments have no record at all, which is not a zero.
    const recorded = cells.has(id + "/disaster_deaths/hazard=all/2018-2022");
    const row = {
      property: values.property,
      employees: [read(WORK + "employee|sex=all"), read(WORK + "all|sex=all")],
      health: HEALTH.map(([type, by]) =>
        read("health_facilities/facility_type=" + type + "|operator=" + by + "/" + reading)),
      // Incidents, deaths, injuries, houses destroyed: 2018 to 2022.
      disasters: local
        ? recorded ? disaster("2018-2022") : null
        : add(YEARS.slice(0, LOCAL_YEARS)),
    };
    if (!local) {
      const months = Array.from({ length: 12 }, (_, i) =>
        cells.get(id + "/rainfall_normal/calendar_month=" + (i + 1)) ??
        read("rainfall_normal/calendar_month=" + String(i + 1).padStart(2, "0")));
      const sum = (list) => list.reduce((a, b) => a + b, 0);
      row.allYears = add(YEARS);
      // An average year, an average monsoon, and the latest monsoon.
      row.rain = [sum(months), sum(months.slice(5, 9)),
        read("rainfall_monsoon/none/" + monsoon)].map(round);
    }
    return [id, level, row];
  });

  const silent = rows.filter(([, , r]) => !r.disasters).length;
  if (rows.length !== 838 || silent > 10)
    throw new Error("Incomplete comparison topics: " + silent + " without disaster records");
  const sources = Object.fromEntries(
    SOURCES.map((id) => {
      const d = datasets.find((x) => x.dataset_id === id);
      if (!d) throw new Error("Missing source " + id);
      return [id, [d.publisher_name_en, d.url || d.publisher_homepage]];
    }),
  );
  fs.writeFileSync(path.join(dir, "compare-meta.json"), JSON.stringify({
    health: new Date(reading + "T00:00:00Z").toLocaleDateString("en-GB",
      { month: "long", year: "numeric", timeZone: "UTC" }),
    monsoon, sources,
  }));
  for (const local of [false, true])
    fs.writeFileSync(
      path.join(dir, local ? "compare-topics-local.json" : "compare-topics.json"),
      JSON.stringify(Object.fromEntries(
        rows.filter(([, level]) => (level === 3) === local).map(([id, , row]) => [id, row]))),
    );
}
