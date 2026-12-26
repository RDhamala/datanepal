import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- a plain .mjs build script, imported for its rule.
import { MIN_CHILDREN, suppressSmallBirthCounts } from "../scripts/build-wards.mjs";
import { birthFigures, type WardFileRow } from "./wards";

const CHILDREN = 13;
const REGISTERED = 14;

/** Ward rows holding only what the rule reads: [children, registered]. */
function wards(...pairs: [number, number][]): WardFileRow[] {
  return pairs.map(([children, registered]) => {
    const row: WardFileRow = new Array(15).fill(1);
    row[CHILDREN] = children;
    row[REGISTERED] = registered;
    return row;
  });
}
const withheld = (rows: WardFileRow[]) =>
  rows
    .map((r, n) => (r[CHILDREN] === null && r[REGISTERED] === null ? n + 1 : 0))
    .filter(Boolean);

describe("small ward birth-registration counts", () => {
  it("withholds nothing when every ward has at least ten children", () => {
    const rows = wards([10, 10], [30, 29], [200, 150]);
    expect(suppressSmallBirthCounts(rows)).toBe(0);
    expect(withheld(rows)).toEqual([]);
    expect(MIN_CHILDREN).toBe(10);
  });

  it.each([0, 1, 9])(
    "withholds a ward with %i children, and one more to stop subtraction",
    (n) => {
      const rows = wards([n, 0], [40, 40], [12, 6], [300, 200]);
      suppressSmallBirthCounts(rows);
      // The small ward, then the next smallest (12 children), which is enough
      // for two hidden wards holding at least ten.
      expect(withheld(rows)).toEqual([1, 3]);
    },
  );

  it("keeps adding the next smallest until the hidden wards hold ten", () => {
    const rows = wards([1, 1], [2, 0], [3, 3], [50, 40]);
    suppressSmallBirthCounts(rows);
    // 1 + 2 + 3 = 6 is still under ten, so the 50-child ward goes too.
    expect(withheld(rows)).toEqual([1, 2, 3, 4]);
  });

  it("withholds both counts, not just the share, for all-registered and none-registered wards", () => {
    for (const registered of [0, 5]) {
      const rows = wards([5, registered], [11, 5], [90, 80]);
      suppressSmallBirthCounts(rows);
      expect(rows[0][CHILDREN]).toBeNull();
      expect(rows[0][REGISTERED]).toBeNull();
      expect(birthFigures(rows)[0]).toBeNull();
      expect(birthFigures(rows)[2]).toEqual({
        ward: 3,
        base: 90,
        value: (100 * 80) / 90,
      });
    }
  });
});

describe("the generated ward files", () => {
  const dir = path.join(__dirname, "..", "generated", "wards");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];

  it.skipIf(!files.length)(
    "publish no ward birth count under ten, and never one hidden ward alone",
    () => {
      let hidden = 0;
      for (const f of files) {
        const units: Record<string, WardFileRow[]> = JSON.parse(
          fs.readFileSync(path.join(dir, f), "utf8"),
        );
        for (const rows of Object.values(units)) {
          const gone = rows.filter((r) => r[CHILDREN] === null);
          for (const r of rows) {
            // Withheld means both cells, or neither.
            expect(r[CHILDREN] === null).toBe(r[REGISTERED] === null);
            if (r[CHILDREN] !== null)
              expect(r[CHILDREN]).toBeGreaterThanOrEqual(MIN_CHILDREN);
          }
          expect(gone.length === 0 || gone.length >= 2).toBe(true);
          hidden += gone.length;
        }
      }
      // 16 wards are under ten at the 2021 census; their partners make more.
      expect(hidden).toBeGreaterThanOrEqual(16);
    },
  );
});
