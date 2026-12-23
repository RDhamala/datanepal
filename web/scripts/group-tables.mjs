import fs from "node:fs";
import path from "node:path";

// Census topics the homepage reader draws as one ranked list. Each gets its own
// private file, loaded when the topic is opened. A place's rows are one flat
// list, largest group first: [group, people, ...], or [group, people, women, ...]
// where the topic is split by sex. `group` is a position in `names`.
const topics = [
  {
    file: "religion", indicator: "population_by_religion", dimension: "religion",
    split: true, national: 29164578,
  },
  {
    file: "mother-tongue", indicator: "population_by_mother_tongue",
    dimension: "mother_tongue", split: true, national: 29164578,
  },
  {
    file: "caste-ethnicity", indicator: "population_by_caste_ethnicity",
    dimension: "caste_ethnicity", split: true, national: 29164578,
  },
  // Everyone aged 10 and over who worked in the year before the census.
  {
    file: "industry",
    indicator: "population_by_industry",
    dimension: "industry",
    split: true,
    national: 14983310,
  },
  // Every child aged 5 to 14, and nobody older.
  {
    file: "school-attendance",
    indicator: "population_by_school_attendance",
    dimension: "school_attendance",
    split: true,
    national: 5676292,
  },
];
const PLACES = 838;

export function writeGroupTables(dir, profiles, observations, members) {
  fs.mkdirSync(dir, { recursive: true });
  const wanted = new Map(topics.map((t) => [t.indicator, t]));
  const cells = new Map(topics.map((t) => [t.indicator, new Map()]));
  for (const o of observations) {
    const topic = wanted.get(o.indicator_id);
    if (!topic) continue;
    const dims = new Map(o.dimension_key.split("|").map((d) => d.split("=")));
    const member = dims.get(topic.dimension);
    const sex = dims.get("sex") ?? "all";
    const key = o.place_id + "/" + member + "/" + sex;
    const { value_numeric: people } = o;
    if (!member || o.status !== "actual" || !o.period_start.startsWith("2021-") ||
        !Number.isSafeInteger(people) || people < 0)
      throw new Error("Invalid group cell " + key);
    const places = cells.get(topic.indicator);
    if (!places.has(o.place_id)) places.set(o.place_id, new Map());
    const groups = places.get(o.place_id);
    if (!groups.has(member)) groups.set(member, {});
    if (sex in groups.get(member)) throw new Error("Duplicate group cell " + key);
    groups.get(member)[sex] = people;
  }
  for (const topic of topics) {
    const names = members
      .filter((m) => m.dimension_id === topic.dimension && m.member_id !== "all")
      .sort((a, b) => a.sort_order - b.sort_order);
    const position = new Map(names.map((m, i) => [m.member_id, i]));
    const places = {};
    for (const { id, level } of profiles) {
      const groups = cells.get(topic.indicator).get(id);
      const total = groups?.get("all");
      if (!total?.all) throw new Error("Missing " + topic.file + " in " + id);
      groups.delete("all");
      const rows = [...groups].map(([member, n]) => [position.get(member), n]);
      for (const sex of topic.split ? ["all", "female", "male"] : ["all"]) {
        if (rows.reduce((sum, [, n]) => sum + n[sex], 0) !== total[sex])
          throw new Error("Groups do not sum to the total: " + topic.file + "/" + sex + " in " + id);
      }
      if (rows.some(([i, n]) => i === undefined || (topic.split && n.female + n.male !== n.all)))
        throw new Error("Check groups: " + topic.file + " in " + id);
      if (level === 0 && total.all !== topic.national)
        throw new Error("Check national " + topic.file);
      places[id] = rows.sort((a, b) => b[1].all - a[1].all || a[0] - b[0])
        .flatMap(([i, n]) => (topic.split ? [i, n.all, n.female] : [i, n.all]));
    }
    if (Object.keys(places).length !== PLACES) throw new Error("Incomplete " + topic.file);
    fs.writeFileSync(path.join(dir, topic.file + ".json"), JSON.stringify({
      names: names.map((m) => m.name_en), split: topic.split, places,
    }));
  }
}
