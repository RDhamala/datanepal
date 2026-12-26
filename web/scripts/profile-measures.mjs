// Build from the same release as the compare index. This private module is
// loaded on demand for peer comparisons. No additional public data endpoint.
const literacy = (sex) => [
  "literate_population", "sex=" + sex, "population_5plus", "sex=" + sex,
];
const share = (indicator, dimension, member, suffix = "") => [
  indicator, dimension + "=" + member + suffix, indicator, dimension + "=all" + suffix,
];
const fields = {
  wood: share("households_by_cooking_fuel", "cooking_fuel", "firewood"),
  noToilet: share("households_by_toilet", "toilet_type", "none"),
  noDisability: share("population_by_disability", "disability", "none", "|sex=all"),
  unstated: share("population_by_disability", "disability", "not_stated", "|sex=all"),
  literacy: literacy("all"),
  female: literacy("female"),
  male: literacy("male"),
  water: share("households_by_drinking_water", "drinking_water_source", "tap_piped_in_premises"),
  internet: share("households_by_facility", "household_facility", "internet"),
  lighting: share("households_by_lighting", "lighting_source", "electricity"),
  work: share("population_by_economic_activity", "economic_activity", "employed", "|sex=all"),
  farm: share("population_by_industry", "industry", "agriculture", "|sex=all"),
  noProperty: share("households_by_female_property", "female_property", "none"),
  noAnswer: share("households_by_female_property", "female_property", "not_stated"),
  abroad: share("absent_population_by_reason", "absence_reason", "salary_wage_job", "|sex=all"),
};

export function profileMeasures(observations, places, byId, aliases) {
  const needed = new Set(Object.values(fields).flatMap(([a, m, b, n]) => [a + "/" + m, b + "/" + n]));
  const counts = new Map();
  for (const row of observations) {
    if (row.dataset_id !== "nso-nphc-2021" || row.status !== "actual" ||
        !row.period_start.startsWith("2021-")) continue;
    const cell = row.indicator_id + "/" + row.dimension_key;
    if (!needed.has(cell)) continue;
    const id = row.place_id + "/" + cell;
    if (counts.has(id)) throw new Error("Duplicate census cell " + id);
    counts.set(id, row.value_numeric);
  }
  return places.map((p) => {
    const parent = byId.get(p.parent_place_id);
    const values = {};
    for (const [measure, [a, m, b, n]] of Object.entries(fields)) {
      const x = counts.get(p.place_id + "/" + a + "/" + m);
      const total = counts.get(p.place_id + "/" + b + "/" + n);
      if (!Number.isSafeInteger(x) || !Number.isSafeInteger(total) ||
          total <= 0 || x < 0 || x > total) {
        throw new Error("Check " + measure + " in " + p.place_id);
      }
      values[measure] = [x, total];
    }
    const [none, total] = values.noDisability;
    const reported = total - none - values.unstated[0];
    if (reported < 0) throw new Error("Check disability in " + p.place_id);
    values.disability = [reported, total];
    values.toilet = [values.noToilet[1] - values.noToilet[0], values.noToilet[1]];
    const [without, homes] = values.noProperty;
    const owned = homes - without - values.noAnswer[0];
    if (owned < 0) throw new Error("Check women's property in " + p.place_id);
    values.property = [owned, homes];
    delete values.noProperty;
    delete values.noAnswer;
    delete values.noToilet;
    delete values.unstated;
    delete values.noDisability;
    return {
      id: p.place_id, name: p.name_en, // Municipality's own spelling, https://paribartanmun.gov.np/local-level-profile/
      ne: p.name_ne ?? (p.ocha_pcode === "NP0554402" ? "परिवर्तन गाउँपालिका" : null),
      level: p.admin_level, parent: parent?.name_en ?? "", type: p.place_type,
      aliases: aliases.get(p.place_id) ?? [], values,
    };
  });
}
