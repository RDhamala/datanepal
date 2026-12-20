import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { PlaceBoundary } from "./data";
import { displayBoundaries } from "./display-boundaries";
import { parseGeometry } from "./geo";
import outline from "./byas-outline.json";

const source: PlaceBoundary[] = JSON.parse(
  readFileSync(join(process.cwd(), "../publish/dist/place_boundaries.json"), "utf8"),
);

it("joins the same northwestern arc at all three levels and preserves other borders", () => {
  const before = source.map((row) => row.geometry_geojson);
  const shown = displayBoundaries(source);
  expect(source.map((row) => row.geometry_geojson)).toEqual(before);
  expect(shown.map((row) => row.place_id)).toEqual(source.map((row) => row.place_id));
  const changed = shown.filter((row, i) => row.geometry_geojson !== before[i]);
  expect(changed.map((row) => row.ocha_pcode).sort()).toEqual([
    "NP07",
    "NP0775",
    "NP0775401",
  ]);
  for (const row of changed) {
    const ring = parseGeometry(row.geometry_geojson)[0][0];
    expect(ring[0]).toEqual(ring.at(-1));
    const start = ring.findIndex(([x, y]) => x === 81.09819 && y === 30.10013);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(ring.slice(start, start + outline.length)).toEqual(outline);
    expect(ring.some(([x, y]) => x < 80.62 && y > 30.47)).toBe(true);
    expect(
      ring.slice(1).some(([x, y], i) => x === ring[i][0] && y === ring[i][1]),
    ).toBe(false);
  }
});

it("requires review if a source ring moves or a target is missing", () => {
  const byas = source.find((row) => row.ocha_pcode === "NP0775401")!;
  const moved = byas.geometry_geojson.replace("81.09819", "81.09818");
  expect(() => displayBoundaries([{ ...byas, geometry_geojson: moved }])).toThrow(
    /Review northwestern map joins/,
  );
  expect(() => displayBoundaries(source.filter((row) => row !== byas))).toThrow(
    /Missing boundaries: NP0775401/,
  );
});
