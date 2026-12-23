import { allPlaces, foodPriceObservations, places, table, units } from "./data";
import type { Observation, Place } from "./data";
import { hrefOf } from "./editorial";

/*
  The World Food Programme's monthly food prices, by market town (ADR-0020).

  A price belongs to its town. The local government, district and province a
  town lies in list it by name; none is given a price of its own. The "middle"
  price is the median of the towns priced that month, and is never called a
  national price: the towns were chosen, not sampled.
*/

export type Food = { id: string; name: string; /** "kg", "litre" */ per: string };

export type Town = {
  name: string;
  /** The local government the market stands in, which may have another name. */
  local: Place;
  district: Place;
  province: Place;
  href: string;
  /** One entry per month for each food; null where none was collected. */
  prices: Record<string, (number | null)[]>;
};

export type FoodPrices = {
  /** Every month from the first to the newest, "2019-04". None is skipped. */
  months: string[];
  foods: Food[];
  towns: Town[];
  /** Across the towns priced that month, for each food. */
  low: Record<string, (number | null)[]>;
  middle: Record<string, (number | null)[]>;
  high: Record<string, (number | null)[]>;
};

const PER: Record<string, string> = {
  npr_per_kg: "kg",
  npr_per_litre: "litre",
  npr_per_dozen: "dozen",
  npr_each: "piece",
};

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Every calendar month between two, so a month nobody priced stays a gap. */
export function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= last) return out;
    if (++m > 12) [y, m] = [y + 1, 1];
  }
}

let cache: Promise<FoodPrices> | undefined;
export const foodPrices = () => (cache ??= build());

async function build(): Promise<FoodPrices> {
  const [obs, everywhere, current, members, us] = await Promise.all([
    foodPriceObservations(),
    allPlaces(),
    places(),
    table<{
      dimension_id: string;
      member_id: string;
      name_en: string;
      sort_order: number;
    }>("dimension_members.parquet"),
    units(),
  ]);
  const known = new Set(us.map((u) => u.unit_id));
  const foodOf = (o: Observation) => o.dimension_key.replace(/^food=/, "");
  const starts = obs.map((o) => o.period_start.slice(0, 7)).sort();
  const months = monthsBetween(starts[0], starts.at(-1)!);
  const at = new Map(months.map((m, i) => [m, i]));

  const unitOf = new Map(obs.map((o) => [foodOf(o), o.unit_id]));
  const foods = members
    .filter((m) => m.dimension_id === "food" && unitOf.has(m.member_id))
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((m) => {
      const unit = unitOf.get(m.member_id)!;
      if (!known.has(unit) || !PER[unit]) throw new Error(`No wording for ${unit}`);
      return { id: m.member_id, name: m.name_en, per: PER[unit] };
    });
  const empty = () =>
    Object.fromEntries(
      foods.map((f) => [f.id, months.map((): number | null => null)]),
    ) as Record<string, (number | null)[]>;

  const byId = new Map(current.map((p) => [p.place_id, p]));
  const markets = new Map(
    everywhere.filter((p) => p.place_type === "market").map((p) => [p.place_id, p]),
  );
  const towns = new Map<string, Town>();
  for (const o of obs) {
    const market = markets.get(o.place_id!);
    const local = market && byId.get(market.parent_place_id!);
    const district = local && byId.get(local.parent_place_id!);
    const province = district && byId.get(district.parent_place_id!);
    if (!market || !local || !district || !province)
      throw new Error(`Food price outside the map: ${o.place_id}`);
    let town = towns.get(market.place_id);
    if (!town) {
      const href = hrefOf(local, byId);
      town = { name: market.name_en, local, district, province, href, prices: empty() };
      towns.set(market.place_id, town);
    }
    town.prices[foodOf(o)][at.get(o.period_start.slice(0, 7))!] = o.value_numeric;
  }

  const list = [...towns.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
  const [low, middle, high] = [empty(), empty(), empty()];
  for (const f of foods)
    months.forEach((_, i) => {
      const seen = list.flatMap((t) => t.prices[f.id][i] ?? []);
      if (!seen.length) return;
      low[f.id][i] = Math.min(...seen);
      middle[f.id][i] = median(seen);
      high[f.id][i] = Math.max(...seen);
    });
  return { months, foods, towns: list, low, middle, high };
}

/** The priced towns inside a place; every town for Nepal. */
export async function townsIn(place: Place): Promise<Town[]> {
  const { towns } = await foodPrices();
  if (place.place_type === "country") return towns;
  return towns.filter((t) =>
    [t.local, t.district, t.province].some((p) => p.place_id === place.place_id),
  );
}
