/*
  Draws every local government on one map of Nepal, for /rankings/.

    npx vite-node scripts/draw-nepal-locals.ts

  The result is committed, like the other outlines in lib/atlas, so a build
  does no geometry. Run it again when published boundaries change;
  rankings.test.ts fails if a place has no outline. It uses displayBoundaries,
  so the north-western border matches every other map on the site.
*/
import fs from "node:fs";
import path from "node:path";
import type { Place, PlaceBoundary } from "../lib/data";
import { displayBoundaries } from "../lib/display-boundaries";
import { parseGeometry, projector, toPath } from "../lib/geo";

const read = <T>(name: string): T[] =>
  JSON.parse(
    fs.readFileSync(path.join("..", "publish", "dist", name + ".json"), "utf8"),
  );
const rows = displayBoundaries(read<PlaceBoundary>("place_boundaries"));
const places = new Map(read<Place>("places").map((p) => [p.place_id, p]));
const shape = (r: PlaceBoundary) => parseGeometry(r.geometry_geojson);
const of = (level: number) =>
  rows.filter(
    (r) => Number(r.admin_level) === level && r.place_type !== "protected_area",
  );

const { project, width, height } = projector(rows.map(shape), {
  maxWidth: 1100,
  maxHeight: 700,
});
const draw = (r: PlaceBoundary) => toPath(shape(r), project);
const locals = Object.fromEntries(
  of(3).map((r) => {
    const local = places.get(r.place_id)!;
    const district = places.get(local.parent_place_id!)!;
    const province = places.get(district.parent_place_id!)!;
    return [[province.slug, district.slug, local.slug].join("/"), draw(r)];
  }),
);
if (Object.keys(locals).length !== 753)
  throw new Error("Expected 753 local governments");
const provinces = of(1).map(draw).join("");
fs.writeFileSync(
  path.join("lib", "atlas", "nepal-locals.json"),
  JSON.stringify({ box: `0 0 ${width} ${height}`, provinces, locals }) + "\n",
);
