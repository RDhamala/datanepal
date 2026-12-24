/**
 * What each ward row in generated/wards holds, and the reader figures it can
 * answer. scripts/build-wards.mjs writes the columns and checks that every
 * one sums to its local government.
 */
export type WardRow = number[];

const HOUSEHOLDS = 1;

type Measure = {
  /** A count, or the top of a rate when `of` names what it is out of. */
  cell: number;
  of?: number;
  noun: string;
  /** Counted as everyone in `of` except this cell. */
  except?: boolean;
};

/** Keyed by position in `census` (lib/place-stories.ts). */
export const wardMeasures: Record<number, Measure | undefined> = {
  0: { cell: 3, of: 2, noun: "people aged 5+" },
  1: { cell: HOUSEHOLDS, noun: "households" },
  3: { cell: 2, noun: "people aged 5+" },
  4: { cell: 3, noun: "people" },
  5: { cell: 0, noun: "people" },
  6: { cell: 5, of: 4, noun: "women and girls aged 5+" },
  7: { cell: 7, of: 6, noun: "men and boys aged 5+" },
  8: { cell: 8, of: HOUSEHOLDS, noun: "households" },
  10: { cell: 9, of: HOUSEHOLDS, noun: "households" },
  11: { cell: 10, of: HOUSEHOLDS, noun: "households", except: true },
  12: { cell: 11, of: HOUSEHOLDS, noun: "households" },
};

/** Children aged 0–5 whose birth is registered, out of all of them. Not a census
 * story, so it has no position there and appears only in the ward table. */
export const birthRegistration: Measure = {
  cell: 14,
  of: 13,
  noun: "children aged 0–5",
};

export type WardFigure = { ward: number; value: number; base: number };

/** One figure for every ward, in ward order, with the count it rests on. */
export function wardFigures(rows: WardRow[], measure: number | Measure): WardFigure[] {
  const m = typeof measure === "number" ? wardMeasures[measure] : measure;
  if (!m) return [];
  return rows.map((cells, i) => {
    const base = cells[m.of ?? m.cell];
    const part = m.except ? base - cells[m.cell] : cells[m.cell];
    return {
      ward: i + 1,
      base,
      value: m.of === undefined ? part : (100 * part) / base,
    };
  });
}
