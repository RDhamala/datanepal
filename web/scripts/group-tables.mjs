import fs from "node:fs";
import path from "node:path";

// Census topics the homepage reader draws as one ranked list. Each gets its own
// private file, loaded when the topic is opened: a place's rows as a flat
// [group, people, group, people, ...] list, where group is a position in
// `names`. A group with nobody in it is left out. A group whose figure is
// withheld has null for people, and `combined` names the group holding the sum.
const topics = [
  {
    file: "religion", indicator: "population_by_religion", dimension: "religion",
    combined: "small_groups", national: 29164578, places: 838,
  },
];

export function writeGroupTables(dir, profiles, observations, members) {
  fs.mkdirSync(dir, { recursive: true });
  const wanted = new Map(topics.map((t) => [t.indicator, t]));
  const cells = new Map(topics.map((t) => [t.file, new Map(profiles.map((p) => [p.id, new Map()]))]));
  for (const o of observations) {
    const topic = wanted.get(o.indicator_id);
    if (!topic || !o.period_start.startsWith("2021-")) continue;
    const place = cells.get(topic.file).get(o.place_id);
    const dims = o.dimension_key.split("|");
    const own = dims.find((d) => d.startsWith(topic.dimension + "="));
    if (!place || !own || dims.some((d) => d !== own && d !== "sex=all"))
      throw new Error("Unknown group cell " + o.place_id + "/" + o.dimension_key);
    const member = own.slice(topic.dimension.length + 1);
    if (place.has(member)) throw new Error("Duplicate group cell " + o.place_id + "/" + member);
    const held = o.status === "suppressed" && o.value_numeric === null;
    if (!held && (o.status !== "actual" || !Number.isSafeInteger(o.value_numeric) || o.value_numeric < 0))
      throw new Error("Invalid group cell " + o.place_id + "/" + member);
    place.set(member, held ? null : o.value_numeric);
  }
  for (const topic of topics) {
    const vocabulary = members
      .filter((m) => m.dimension_id === topic.dimension && m.member_id !== "all")
      .sort((a, b) => a.sort_order - b.sort_order);
    const position = new Map(vocabulary.map((m, i) => [m.member_id, i]));
    const places = {};
    for (const [id, groups] of cells.get(topic.file)) {
      const total = groups.get("all");
      groups.delete("all");
      const rows = [...groups].sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1) || position.get(a[0]) - position.get(b[0]));
      // The parts must still make the whole after withheld groups are left out.
      if (!total || rows.reduce((n, r) => n + (r[1] ?? 0), 0) !== total)
        throw new Error("Groups do not sum to the total: " + topic.file + " in " + id);
      if (rows.some((r) => r[1] === null) !== groups.has(topic.combined) || rows.some((r) => !position.has(r[0])))
        throw new Error("Check combined groups: " + topic.file + " in " + id);
      places[id] = rows.filter((r) => r[1] !== 0 || r[0] === topic.combined)
        .flatMap(([member, people]) => [position.get(member), people]);
    }
    const country = profiles.find((p) => p.level === 0).id;
    if (Object.keys(places).length !== topic.places || cells.get(topic.file).size !== topic.places ||
        places[country].reduce((n, v, i) => n + (i % 2 ? v : 0), 0) !== topic.national)
      throw new Error("Incomplete " + topic.file + " table");
    fs.writeFileSync(path.join(dir, topic.file + ".json"), JSON.stringify({
      names: vocabulary.map((m) => m.name_en),
      combined: position.get(topic.combined) ?? -1,
      places,
    }));
  }
}
