// The parts behind each indicator chart: water sources, destinations, grant
// types and so on. One file per district (with its local governments) and one
// for the nation and provinces, imported only when a reader opens a chart that
// needs it. Every group must add up to the total its source states.
import fs from "node:fs";
import path from "node:path";

const groups = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib", "breakdown-groups.json"), "utf8"),
);
const GRANTS = ["equalization", "conditional", "special", "complementary"];
const TRANSFERS = "federal_transfers_to_local_governments";
const CPI = { all: "all", food: "food_beverages", services: "non_food_services" };
const AGES = Array.from({ length: 17 }, (_, i) =>
  i === 16 ? "80+" : 5 * i + "-" + (5 * i + 4),
);

export function writeBreakdowns(dir, places, constituencies, members, observations) {
  const ids = new Set(places.map((p) => p.place_id));
  const wanted = new Map(Object.values(groups).map((g) => [g.indicator, g]));
  const cells = new Map();
  const put = (place, key, value) => {
    if (!cells.has(place)) cells.set(place, new Map());
    const own = cells.get(place);
    if (own.has(key)) throw new Error("Duplicate breakdown " + place + "/" + key);
    own.set(key, value);
  };
  const seats = new Map(constituencies.map((c) => [c.place_id, c]));
  const partyName = new Map(
    members.filter((m) => m.dimension_id === "party").map((m) => [m.member_id, m.name_en]),
  );
  const winners = new Map();
  for (const o of observations) {
    const year = Number(o.period_start.slice(0, 4));
    const key = o.dimension_key;
    if (seats.has(o.place_id)) {
      // Only the winning party. The elected member's name stays in the source.
      if (o.indicator_id !== "hor_fptp_elected_member") continue;
      const party = key.replace(/^party=/, "");
      if (winners.has(o.place_id) || !partyName.get(party))
        throw new Error("Unknown constituency winner in " + o.place_id);
      winners.set(o.place_id, party);
      continue;
    }
    if (!ids.has(o.place_id)) continue;
    const census = o.status === "actual" && year === 2021;
    const cpi = o.indicator_id === "cpi_inflation_fiscal_year";
    const ages =
      o.indicator_id === "population" && (o.status === "projection" || census);
    if (
      (wanted.has(o.indicator_id) && census) ||
      o.indicator_id === TRANSFERS ||
      ages ||
      cpi
    )
      put(o.place_id, [o.indicator_id, o.status, year, key].join("/"), o.value_numeric);
  }

  const bySeat = new Map();
  for (const [id, seat] of seats) {
    const party = winners.get(id);
    if (!party) throw new Error("No winner for " + seat.name_en);
    const list = bySeat.get(seat.parent_place_id) ?? [];
    list.push([seat.name_en, party, partyName.get(party)]);
    bySeat.set(seat.parent_place_id, list);
  }

  const parts = {};
  for (const place of places) {
    const own = cells.get(place.place_id) ?? new Map();
    const read = (key) => {
      const value = own.get(key);
      if (!Number.isFinite(value) || value < 0)
        throw new Error("Missing breakdown " + place.slug + "/" + key);
      return value;
    };
    const row = {};
    for (const [name, g] of Object.entries(groups)) {
      const at = (member, sex) =>
        read(
          g.indicator + "/actual/2021/" + g.dimension + "=" + member +
            (g.sex ? "|sex=" + sex : ""),
        );
      const values = g.members.map(([id]) => {
        if (!g.sex) return at(id);
        if (at(id, "female") + at(id, "male") !== at(id, "all"))
          throw new Error("Sexes do not sum in " + place.slug + "/" + id);
        return [at(id, "all"), at(id, "female")];
      });
      for (const [i, sex] of g.sex ? [[0, "all"], [1, "female"]] : [[0, ""]]) {
        const sum = values.reduce((n, v) => n + (g.sex ? v[i] : v), 0);
        if (sum !== at("all", sex))
          throw new Error(name + " does not sum in " + place.slug);
      }
      row[name] = values;
    }
    row.grants = [2022, 2023, 2024, 2025].map((year) => {
      const at = (type) =>
        read(TRANSFERS + "/allocation/" + year + "/expenditure_class=all|grant_type=" + type);
      const types = GRANTS.map(at);
      const total = at("all");
      if (Math.abs(types.reduce((a, b) => a + b, 0) - total) > 1)
        throw new Error("Grant types do not sum in " + place.slug + " " + year);
      const actual = own.get(
        TRANSFERS + "/actual/" + year + "/expenditure_class=all|grant_type=all",
      );
      return { year, types, actual: actual ?? null };
    });
    // Male and female by five-year band. The census and the later projection
    // stay apart: one was counted and the other was modelled.
    const local = Number(place.admin_level) === 3;
    const bands = (source, basis, total) => {
      const at = (sex) => AGES.map((age) => read(source + "age_band=" + age + basis + sex));
      const [male, female] = [at("male"), at("female")];
      for (const [values, sex] of [[male, "male"], [female, "female"]]) {
        if (values.reduce((a, b) => a + b, 0) !== read(source + total + sex))
          throw new Error("Age bands do not sum in " + place.slug);
      }
      return male.map((n, i) => [n, female[i]]);
    };
    const residence = "residence_type=" + (local ? "household" : "all") + "|sex=";
    row.ages = bands("population/actual/2021/", "|" + residence, residence);
    if (!local) {
      const source = "population/projection/2023/";
      row.projection = bands(source, "|sex=", "age_band=all|sex=");
      row.seats = places
        .filter(
          (p) =>
            Number(p.admin_level) === 2 &&
            (place.place_type === "country" ||
              p.place_id === place.place_id ||
              p.parent_place_id === place.place_id),
        )
        .flatMap((p) => bySeat.get(p.place_id) ?? [])
        .sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }));
    }
    if (place.place_type === "country") {
      row.prices = Object.fromEntries(
        Object.entries(CPI).map(([id, member]) => [
          id,
          Array.from({ length: 8 }, (_, i) =>
            read("cpi_inflation_fiscal_year/actual/" + (2018 + i) + "/cpi_group=" + member),
          ),
        ]),
      );
    }
    parts[place.place_id] = row;
  }

  const districts = places.filter((p) => Number(p.admin_level) === 2);
  const elected = (level) =>
    places
      .filter((p) => Number(p.admin_level) === level)
      .reduce((n, p) => n + parts[p.place_id].seats.length, 0);
  if (
    Object.keys(parts).length !== 838 ||
    districts.length !== 77 ||
    [0, 1, 2].some((level) => elected(level) !== 165)
  )
    throw new Error("Incomplete breakdowns");

  // Nepal's age bands beside each place, on that place's own basis: local
  // governments count households only, so theirs is the sum of all 753.
  const nation = places.find((p) => p.place_type === "country").place_id;
  const locals = places.filter((p) => Number(p.admin_level) === 3);
  const households = AGES.map((_, i) =>
    [0, 1].map((side) =>
      locals.reduce((n, p) => n + parts[p.place_id].ages[i][side], 0),
    ),
  );
  if (households.flat().reduce((a, b) => a + b, 0) !== 28925480)
    throw new Error("Household ages do not sum");
  for (const p of places)
    if (p.place_id !== nation)
      parts[p.place_id].nepal =
        Number(p.admin_level) === 3 ? households : parts[nation].ages;

  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const write = (name, chosen) =>
    fs.writeFileSync(
      path.join(dir, name + ".json"),
      JSON.stringify(Object.fromEntries(chosen.map((p) => [p.place_id, parts[p.place_id]]))),
    );
  write("nation", places.filter((p) => Number(p.admin_level) < 2));
  for (const d of districts)
    write(d.place_id, [d, ...places.filter((p) => p.parent_place_id === d.place_id)]);
  return parts;
}
