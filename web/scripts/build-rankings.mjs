// What /rankings/ sorts: every local government's figure for each indicator on
// the place pages, one private file per indicator, imported when a reader
// chooses it. Indicators whose order would mislead never reach this file:
// poverty (ADR-0017), disaster records (ADR-0018), the health facility
// register and rainfall are not in `census` or `money` below, and
// rankings.test.ts fails if one appears. Two more stay out because they only
// repeat the population order: people aged 5 and over, and the literate count.
import fs from "node:fs";
import path from "node:path";

const share = (dimension, extra = {}) => ({ dimension, ...extra });
const ANY = { id: "any", less: ["none", "not_stated"] };
const census = {
  population: { cells: [["all", "residence_type=household|sex=all"]] },
  population_by_religion: share("religion", { sex: true }),
  population_by_mother_tongue: share("mother_tongue", { sex: true, partial: true }),
  population_by_caste_ethnicity: share("caste_ethnicity", { sex: true, partial: true }),
  population_by_marital_status: share("marital_status", { sex: true }),
  population_by_birth_registration: share("birth_registration", { sex: true }),
  population_by_disability: share("disability", {
    sex: true, skip: ["none"], derived: { ...ANY, label: "Any disability" },
  }),
  literacy_rate: {
    rate: true,
    cells: [["all", "sex=all", "Everyone"], ["female", "sex=female", "Women"], ["male", "sex=male", "Men"]],
  },
  population_by_education_level: share("education_level", { sex: true }),
  population_by_school_attendance: share("school_attendance", { sex: true }),
  households: { cells: [["all", "residence_type=household"]] },
  households_by_size: share("household_size"),
  // Households could name several items, so these do not add up to the total.
  households_by_facility: share("household_facility", { several: true }),
  households_by_drinking_water: share("drinking_water_source"),
  households_by_lighting: share("lighting_source"),
  households_by_toilet: share("toilet_type", {
    derived: { id: "any", less: ["none"], label: "Any toilet" },
  }),
  households_by_cooking_fuel: share("cooking_fuel"),
  households_by_house_ownership: share("house_ownership"),
  households_by_female_property: share("female_property", {
    derived: { ...ANY, label: "House, land or both" },
  }),
  households_by_roof_material: share("roof_material"),
  households_by_wall_material: share("outer_wall_material"),
  population_by_economic_activity: share("economic_activity", { sex: true }),
  population_by_industry: share("industry", { sex: true }),
  population_by_employment_status: share("employment_status", { sex: true }),
  population_by_occupation: share("occupation", { sex: true }),
  moved_within_nepal_rate: {
    rate: true,
    cells: [["all", "sex=all", "Everyone"], ["female", "sex=female", "Women"], ["male", "sex=male", "Men"]],
  },
  absent_population_abroad: {
    cells: [["all", "sex=all", "Everyone"], ["female", "sex=female", "Women"], ["male", "sex=male", "Men"]],
  },
  absent_population_by_reason: share("absence_reason", { sex: true }),
  absent_population_by_country: share("absence_country", { sex: true }),
};
// A share of a handful of people is not a finding: five people abroad, all of
// them studying, put one place first in Nepal. Below this many people or
// households a share is not ranked. The page says how many places that leaves out.
const LEAST = 100;
const money = {
  federal_transfers_to_local_governments: ["allocation", "expenditure_class=all|grant_type=all"],
  local_government_expenditure: ["actual", "none"],
};
// Nepal's own row gives these with institutions; every other level agrees.
const NATIONAL = {
  population: "residence_type=all|sex=all",
  households: "residence_type=all",
};

export function writeRankings(dir, places, observations, members, aliases) {
  const byId = new Map(places.map((p) => [p.place_id, p]));
  const country = places.find((p) => p.place_type === "country");
  const locals = places
    .filter((p) => p.is_current && Number(p.admin_level) === 3 && p.place_type !== "protected_area")
    .sort((a, b) => a.name_en.localeCompare(b.name_en, "en") || a.place_id.localeCompare(b.place_id));
  if (locals.length !== 753) throw new Error(`[rankings] ${locals.length} local governments`);
  const wanted = new Set([country.place_id, ...locals.map((p) => p.place_id)]);

  const cells = new Map();
  const years = {};
  for (const o of observations) {
    if (!wanted.has(o.place_id)) continue;
    const id = o.indicator_id;
    let key = [id, o.place_id, o.dimension_key].join("/");
    if (census[id]) {
      if (o.dataset_id !== "nso-nphc-2021" || o.status !== "actual") continue;
    } else if (money[id]) {
      const [status, dimension] = money[id];
      if (o.period_type !== "fiscal_year" || o.status !== status || o.dimension_key !== dimension) continue;
      key += "/" + o.period_start;
      if (!(years[id] >= o.period_start)) years[id] = o.period_start;
    } else continue;
    if (cells.has(key)) throw new Error("[rankings] duplicate " + key);
    if (!(o.value_numeric >= 0)) throw new Error("[rankings] bad value " + key);
    cells.set(key, o.value_numeric);
  }
  const need = (key) => {
    const value = cells.get(key);
    if (value === undefined) throw new Error("[rankings] missing " + key);
    return value;
  };

  fs.mkdirSync(dir, { recursive: true });
  const save = (name, value) =>
    fs.writeFileSync(path.join(dir, name + ".json"), JSON.stringify(value));
  const index = [];

  for (const [id, spec] of Object.entries(census)) {
    const at = (place, dimension) => cells.get([id, place, dimension].join("/"));
    if (spec.cells) {
      const nepal = (key) => need([id, country.place_id, NATIONAL[id] ?? key].join("/"));
      save(id, {
        cols: spec.cells.map(([, key]) => ({
          n: locals.map((p) => need([id, p.place_id, key].join("/"))),
          nepal: nepal(key),
        })),
      });
      index.push({
        id, unit: spec.rate ? "percent" : "count", start: "2021-11-25",
        options: spec.cells.map(([option, , label]) => [option, label ?? ""]),
      });
      continue;
    }
    const suffix = spec.sex ? "|sex=all" : "";
    const own = members
      .filter((m) => m.dimension_id === spec.dimension)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((m) => m.member_id)
      .filter((m) => m !== "all");
    const label = new Map(members.filter((m) => m.dimension_id === spec.dimension)
      .map((m) => [m.member_id, m.name_en]));
    const read = (place, member) => at(place, spec.dimension + "=" + member + suffix);
    const total = (place) => {
      const n = read(place, "all");
      if (!(n > 0)) throw new Error("[rankings] no total for " + id + " in " + place);
      const parts = own.map((m) => read(place, m));
      if (!spec.partial && parts.includes(undefined))
        throw new Error("[rankings] incomplete " + id + " in " + place);
      if (!spec.several && parts.reduce((sum, v) => sum + (v ?? 0), 0) !== n)
        throw new Error("[rankings] " + id + " does not sum in " + place);
      if (parts.some((v) => v > n)) throw new Error("[rankings] part above total: " + id);
      return n;
    };
    const { derived } = spec;
    // A remainder is not one thing, and where small groups are folded into it
    // it is not the same thing from one place to the next.
    const chosen = own.filter(
      (m) => m !== "not_stated" && !spec.skip?.includes(m) && !(spec.partial && m === "other"),
    );
    const value = (place, option) =>
      option === derived?.id
        ? derived.less.reduce((n, m) => n - read(place, m), read(place, "all"))
        : read(place, option);
    const options = [...(derived ? [derived.id] : []), ...chosen];
    const data = {
      total: locals.map((p) => total(p.place_id)),
      nepalTotal: total(country.place_id),
      cols: options.map((option) => {
        const all = locals.map((p) => value(p.place_id, option));
        const nepal = value(country.place_id, option);
        if (!all.includes(undefined)) return { n: all, nepal };
        // Listed in fewer than 753 places: the positions, then the counts.
        const listed = all.flatMap((v, i) => (v === undefined ? [] : [i]));
        return { at: listed, n: listed.map((i) => all[i]), nepal };
      }),
    };
    // A group no local government lists has nothing to sort.
    const kept = options.map((_, i) => data.cols[i].n.length > 0 && data.cols[i].nepal !== undefined);
    data.cols = data.cols.filter((_, i) => kept[i]);
    if (data.total.some((n) => n < LEAST)) data.least = LEAST;
    save(id, data);
    index.push({
      id, unit: "share", start: "2021-11-25",
      options: options.filter((_, i) => kept[i])
        .map((m) => [m, m === derived?.id ? derived.label : label.get(m)]),
    });
  }

  // Money is shared across people in households, the only residents a local
  // government reports; Nepal's is divided by the same people.
  const residents = locals.map((p) =>
    need(["population", p.place_id, "residence_type=household|sex=all"].join("/")));
  const everyone = residents.reduce((a, b) => a + b, 0);
  if (everyone !== 28925480) throw new Error("[rankings] household population");
  for (const [id, [, dimension]] of Object.entries(money)) {
    const read = (place) => need([id, place, dimension, years[id]].join("/"));
    const amounts = locals.map((p) => read(p.place_id));
    const nepal = read(country.place_id);
    if (Math.abs(amounts.reduce((a, b) => a + b, 0) - nepal) > 1)
      throw new Error("[rankings] " + id + " does not add up to Nepal");
    save(id, {
      cols: [
        { n: amounts.map((v, i) => v / residents[i]), nepal: nepal / everyone },
        { n: amounts, nepal },
      ],
    });
    index.push({
      id, unit: "rupees", start: years[id],
      options: [["person", "Per person"], ["total", "Total"]],
    });
  }

  const districts = [...new Set(locals.map((p) => p.parent_place_id))].map((id) => byId.get(id));
  const provinces = places
    .filter((p) => p.place_type === "province" && p.is_current)
    .sort((a, b) => a.name_en.localeCompare(b.name_en, "en"));
  if (districts.length !== 77 || provinces.length !== 7) throw new Error("[rankings] geography");
  save("places", {
    provinces: provinces.map((p) => [p.slug, p.name_en]),
    // [name, slug, province, Nepali name]
    districts: districts.map((d) => [
      d.name_en, d.slug, provinces.findIndex((p) => p.place_id === d.parent_place_id), d.name_ne,
    ]),
    // [name, slug, district, type, Nepali name, other published spellings]
    locals: locals.map((p) => [
      p.name_en, p.slug, districts.findIndex((d) => d.place_id === p.parent_place_id),
      p.place_type, p.name_ne, ...(aliases.get(p.place_id) ?? []),
    ]),
  });
  save("index", index);
}
