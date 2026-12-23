/**
 * Where the people living in a place in 2021 had come from.
 *
 * Every figure here but `born` is by last home. Birthplace counts other
 * people (someone who left and came back moved, and lives where they were
 * born), so the two are never put on one chart or divided by each other.
 */

import { dimensionMembers, table, type Observation } from "./data";

export type MovePart = { id: string; name: string; people: number };
export type MoveReason = MovePart & { women: number; men: number };

export type Moves = {
  people: number;
  /** Last home in another local government of Nepal. */
  moved: { all: number; women: number; men: number };
  /** Percent of residents, as published. */
  rate: number;
  homes: MovePart[];
  /** The three below describe `moved.all`, and each sums to it. */
  provinces: MovePart[];
  reasons: MoveReason[];
  stays: MovePart[];
  /** Residents born elsewhere in Nepal: the measure wards have. */
  bornElsewhere: number;
};

const TABLES: Record<string, string> = {
  population_by_former_home: "former_home",
  movers_by_former_province: "former_province",
  movers_by_reason: "move_reason",
  movers_by_length_of_stay: "length_of_stay",
  population_by_birthplace: "birthplace",
};
const RATE = "moved_within_nepal_rate";

/** Kept last in every list: a remainder is not a finding. */
const isRest = (id: string) => id === "other" || id === "not_stated";

export const largestFirst = <T extends MovePart>(parts: T[]): T[] =>
  [...parts].sort(
    (a, b) =>
      Number(isRest(a.id)) - Number(isRest(b.id)) ||
      Number(a.id === "not_stated") - Number(b.id === "not_stated") ||
      b.people - a.people,
  );

let index: Promise<Map<string, Moves>> | undefined;
const movesIndex = () =>
  (index ??= Promise.all([
    table<Observation>("observations.parquet"),
    dimensionMembers(),
  ]).then(([rows, members]) => {
    // place -> "axis=member|sex=…" -> people
    const cells = new Map<string, Map<string, number>>();
    for (const o of rows) {
      if (!o.place_id || (!TABLES[o.indicator_id] && o.indicator_id !== RATE)) continue;
      if (o.value_numeric == null) throw new Error(`Empty move: ${o.observation_id}`);
      const own = cells.get(o.place_id) ?? new Map<string, number>();
      own.set(o.dimension_key, o.value_numeric);
      cells.set(o.place_id, own);
    }
    const listed = (axis: string) =>
      members
        .filter((m) => m.dimension_id === axis && m.member_id !== "all")
        .sort((a, b) => a.sort_order - b.sort_order);
    const axes = Object.fromEntries(Object.values(TABLES).map((a) => [a, listed(a)]));

    const out = new Map<string, Moves>();
    for (const [place, own] of cells) {
      const at = (key: string) => {
        const value = own.get(key);
        if (value === undefined) throw new Error(`No ${key} for ${place}`);
        return value;
      };
      const parts = (axis: string): MovePart[] =>
        axes[axis].map((m) => ({
          id: m.member_id,
          name: m.name_en,
          people: at(`${axis}=${m.member_id}|sex=all`),
        }));
      const moved = (sex: string) =>
        at(`former_home=same_district|sex=${sex}`) +
        at(`former_home=other_district|sex=${sex}`);
      out.set(place, {
        people: at("former_home=all|sex=all"),
        moved: { all: moved("all"), women: moved("female"), men: moved("male") },
        rate: at("sex=all"),
        homes: parts("former_home"),
        provinces: parts("former_province"),
        reasons: axes.move_reason.map((m) => ({
          id: m.member_id,
          name: m.name_en,
          people: at(`move_reason=${m.member_id}|sex=all`),
          women: at(`move_reason=${m.member_id}|sex=female`),
          men: at(`move_reason=${m.member_id}|sex=male`),
        })),
        stays: parts("length_of_stay"),
        bornElsewhere: at("birthplace=elsewhere_in_nepal|sex=all"),
      });
    }
    return out;
  }));

export async function movesFor(placeId: string): Promise<Moves | null> {
  return (await movesIndex()).get(placeId) ?? null;
}

export type Exchange = { province: string; came: number; left: number };

/**
 * People who came to each province from the other six, and people who left it
 * for one of them and live there still. Moves inside a province are in
 * neither, and nor are people whose former province is not stated.
 */
export function exchanges(provinces: { name: string; moves: Moves }[]): Exchange[] {
  const from = (moves: Moves, name: string) => {
    const origin = moves.provinces.find((p) => p.name === name);
    if (!origin) throw new Error(`No former province called ${name}`);
    return origin.people;
  };
  return provinces.map(({ name, moves }) => {
    const others = provinces.filter((p) => p.name !== name);
    return {
      province: name,
      came: others.reduce((n, p) => n + from(moves, p.name), 0),
      left: others.reduce((n, p) => n + from(p.moves, name), 0),
    };
  });
}
