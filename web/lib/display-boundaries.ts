import outline from "./byas-outline.json";
import type { PlaceBoundary } from "./data";
import type { Ring } from "./geo";

// Open Knowledge Nepal, LocalBoundaries (CC BY 4.0). See extract-byas-outline.mjs.
// Only the exterior arc changes. Replacing whole districts would move shared
// borders away from adjacent OCHA polygons. Statistics and area stay as published.
const codes = new Set(["NP07", "NP0775", "NP0775401"]);

export function displayBoundaries(rows: PlaceBoundary[]): PlaceBoundary[] {
  const pending = new Set(codes);
  const result = rows.map((row) => {
    const code = row.ocha_pcode;
    if (!codes.has(code)) return row;
    if (!pending.delete(code)) throw new Error(`Duplicate boundary for ${code}`);
    const shape: { type: string; coordinates: Ring[][] } = JSON.parse(
      row.geometry_geojson,
    );
    const ring = shape.coordinates[0][0];
    const find = ([x, y]: number[]) =>
      ring.findIndex(([lon, lat]) => lon === x && lat === y);
    const start = find(outline[0]);
    const end = find(outline[outline.length - 1]);
    // A changed source, rotated ring or new winding needs a reviewed join.
    // Never silently attach the arc to the wrong side of the polygon.
    if (
      shape.type !== "MultiPolygon" ||
      start < 0 ||
      end <= start ||
      ring.slice(start, end).some(([x, y]) => y < 30.09 || x > 81.12)
    ) {
      throw new Error(`Review northwestern map joins for ${code}`);
    }
    ring.splice(start, end - start + 1, ...(outline as Ring));
    return { ...row, geometry_geojson: JSON.stringify(shape) };
  });
  if (pending.size) throw new Error(`Missing boundaries: ${[...pending].join(", ")}`);
  return result;
}
