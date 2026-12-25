// The 2021 census by ward, one file per district, imported only when a reader
// opens a ward view. Wards stay out of places() and of every shared bundle
// (docs/adr/0015): 6,743 of them would outweigh everything else a page loads.
import fs from "node:fs";
import path from "node:path";

// Counts, in the order lib/wards.ts names them. Rates are worked out from
// these, so a rate can always be shown beside the number of people behind it.
const CELLS = [
  "population/residence_type=household|sex=all",
  "households/residence_type=household",
  "population_5plus/sex=all",
  "literate_population/sex=all",
  "population_5plus/sex=female",
  "literate_population/sex=female",
  "population_5plus/sex=male",
  "literate_population/sex=male",
  "households_by_drinking_water/drinking_water_source=tap_piped_in_premises",
  "households_by_lighting/lighting_source=electricity",
  "households_by_toilet/toilet_type=none",
  "households_by_cooking_fuel/cooking_fuel=firewood",
  "population_by_birthplace/birthplace=elsewhere_in_nepal|sex=all",
  "population_by_birth_registration/birth_registration=all|sex=all",
  "population_by_birth_registration/birth_registration=registered|sex=all",
];

export function writeWards(dir, places, observations, wardObservations) {
  const column = new Map(CELLS.map((key, i) => [key, i]));
  const collect = (rows, wanted) => {
    const out = new Map();
    for (const o of rows) {
      const i = column.get(o.indicator_id + "/" + o.dimension_key);
      if (i === undefined || o.status !== "actual" || !wanted.has(o.place_id)) continue;
      if (!o.period_start.startsWith("2021-")) continue;
      if (!out.has(o.place_id)) out.set(o.place_id, []);
      const cells = out.get(o.place_id);
      if (i in cells || !Number.isSafeInteger(o.value_numeric))
        throw new Error("Invalid ward cell " + o.place_id + "/" + CELLS[i]);
      cells[i] = o.value_numeric;
    }
    return out;
  };
  const current = places.filter((p) => p.is_current);
  const wards = current.filter((p) => p.place_type === "ward");
  const districts = current.filter((p) => p.place_type === "district");
  const locals = current.filter(
    (p) =>
      Number(p.admin_level) === 3 &&
      districts.some((d) => d.place_id === p.parent_place_id),
  );
  if (wards.length !== 6743 || locals.length !== 753)
    throw new Error(
      `Expected 6743 wards in 753 local governments, found ${wards.length} in ${locals.length}`,
    );

  const own = collect(wardObservations, new Set(wards.map((p) => p.place_id)));
  const whole = collect(observations, new Set(locals.map((p) => p.place_id)));
  const inside = new Map(locals.map((p) => [p.place_id, []]));
  for (const w of wards) {
    const number = Number(
      w.ocha_pcode?.split(":ward:")[1] ?? w.slug.replace("ward-", ""),
    );
    const list = inside.get(w.parent_place_id);
    // Position in the list is the ward number, so a gap would mislabel a ward.
    if (!list || !Number.isInteger(number) || number < 1 || list[number - 1])
      throw new Error("Unexpected ward " + w.place_id);
    list[number - 1] = own.get(w.place_id);
  }
  for (const p of locals) {
    const rows = inside.get(p.place_id);
    const total = whole.get(p.place_id);
    CELLS.forEach((key, i) => {
      let sum = 0;
      for (let n = 0; n < rows.length; n++) {
        const value = rows[n]?.[i];
        if (value === undefined)
          throw new Error(`Ward ${n + 1} of ${p.slug} has no ${key}`);
        sum += value;
      }
      if (!rows.length || sum !== total?.[i])
        throw new Error(`Wards of ${p.slug} do not sum for ${key}`);
    });
  }

  // Birth registration rests on few children in some wards: in a ward with
  // one child, 0% or 100% tells a neighbour that child's status. So a ward
  // with fewer than MIN_CHILDREN children publishes neither count, and the
  // file never holds them. One hidden ward could still be worked out from its
  // local government's total less the others, so wards are hidden in groups:
  // at least two in a local government, together holding MIN_CHILDREN or
  // more, adding the next smallest until both hold. Applied after the sums
  // are checked, which need every real value.
  for (const p of locals) suppressSmallBirthCounts(inside.get(p.place_id));

  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const d of districts)
    fs.writeFileSync(
      path.join(dir, d.place_id + ".json"),
      JSON.stringify(
        Object.fromEntries(
          locals
            .filter((p) => p.parent_place_id === d.place_id)
            .map((p) => [p.place_id, inside.get(p.place_id)]),
        ),
      ),
    );
}

export const MIN_CHILDREN = 10;
const CHILDREN = CELLS.indexOf(
  "population_by_birth_registration/birth_registration=all|sex=all",
);
const REGISTERED = CELLS.indexOf(
  "population_by_birth_registration/birth_registration=registered|sex=all",
);

/** Blank the birth-registration cells of wards too small to publish, and enough
    others that the blanked ones cannot be recovered by subtraction. */
export function suppressSmallBirthCounts(rows) {
  const order = rows
    .map((cells, n) => [cells[CHILDREN], n])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hidden = order.filter(([children]) => children < MIN_CHILDREN);
  if (!hidden.length) return 0;
  let total = hidden.reduce((sum, [children]) => sum + children, 0);
  for (const next of order.slice(hidden.length)) {
    if (hidden.length >= 2 && total >= MIN_CHILDREN) break;
    hidden.push(next);
    total += next[0];
  }
  for (const [, n] of hidden) {
    rows[n][CHILDREN] = null;
    rows[n][REGISTERED] = null;
  }
  return hidden.length;
}
