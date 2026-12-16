/**
 * Web Mercator projection to SVG coordinates, at build time.
 *
 * Shared by the choropleth and the reference map. Extracted because the two
 * maps must agree exactly: they sit on the same page showing the same country,
 * and two copies of a projection are two chances to get the axis units wrong.
 *
 * That mistake has already happened once here. `mercatorY` returns a
 * radian-scale value; leaving longitude in degrees gave Nepal an aspect ratio of
 * 91:1 instead of about 2.4:1, and the country rendered as a horizontal smear a
 * few pixels tall. Both axes are converted, in one place.
 */

/** A closed ring of [lon, lat] pairs. */
export type Ring = [number, number][];

export function mercatorX(lon: number): number {
  return (lon * Math.PI) / 180;
}

export function mercatorY(lat: number): number {
  const clamped = Math.max(-85, Math.min(85, lat));
  return Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
}

export type Project = (lon: number, lat: number) => [number, number];

const PAD = 6;

/**
 * Fit a set of shapes inside a bounding frame, preserving aspect ratio.
 *
 * Takes *every* shape that will be drawn so they stay in register: a district
 * layer and a province outline layer must share one bounding box or the borders
 * will not line up.
 *
 * Bounded by width *and* height, rather than height alone, because SVG user
 * units are not pixels — they scale with the viewBox. Deriving the frame from
 * height alone gave Nepal a ~900-unit-wide viewBox and a single district a
 * ~200-unit-wide one; both then stretched to the same container width, so a
 * 9-unit label rendered at 11px on the national map and at 40px on the district
 * map. Constraining width keeps one user unit close to one rendered pixel on
 * every map, which is what makes a shared font size mean the same thing.
 */
export function projector(
  shapes: Ring[][][],
  frame: { maxWidth: number; maxHeight: number },
): { width: number; height: number; project: Project } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const polygons of shapes) {
    for (const poly of polygons) {
      for (const ring of poly) {
        for (const [lon, lat] of ring) {
          const x = mercatorX(lon);
          const y = mercatorY(lat);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const aspect = spanX / spanY;

  // Whichever bound binds first decides the frame; the other shrinks to fit, so
  // the shape is never stretched and never overflows.
  const innerW = frame.maxWidth - PAD * 2;
  const innerH = frame.maxHeight - PAD * 2;
  const [fitW, fitH] =
    innerW / innerH > aspect ? [innerH * aspect, innerH] : [innerW, innerW / aspect];

  const width = Math.round(fitW) + PAD * 2;
  const height = Math.round(fitH) + PAD * 2;

  // Pixels per Mercator unit.
  const pxPerUnit = Math.min(fitW / spanX, fitH / spanY);
  const offsetX = PAD + (fitW - spanX * pxPerUnit) / 2;
  const offsetY = PAD + (fitH - spanY * pxPerUnit) / 2;

  const project: Project = (lon, lat) => [
    offsetX + (mercatorX(lon) - minX) * pxPerUnit,
    // SVG y grows downward; Mercator y grows north.
    offsetY + (maxY - mercatorY(lat)) * pxPerUnit,
  ];

  return { width, height, project };
}

/**
 * An SVG path for a MultiPolygon's worth of rings.
 *
 * Written compactly, because every map is in a place page twice -- once as
 * HTML and once in the payload React hydrates from -- and the paths were the
 * largest single thing on it. Three savings, none visible:
 *
 * - Whole units. Maps are drawn at 200 to 600 px across, so a unit is already
 *   finer than a pixel; the tenth that used to be written was below anything a
 *   screen can show. A ring under 20 units across keeps its tenth, so a small
 *   municipality on a province map stays a shape rather than collapsing to a
 *   dot nobody can click.
 * - Points that do not change the drawn line are dropped: a
 *   Douglas-Peucker pass at half a unit, so nothing moves by more than half a
 *   pixel at the largest size a map is drawn. Neighbouring shapes are
 *   simplified separately and can disagree along a shared border by that
 *   much, which no screen shows.
 * - One absolute M per ring, then relative steps: "M45 116l-3-2 1-2" rather
 *   than "M45,116 42,114 43,112". Steps between neighbouring points are one
 *   or two digits where absolutes are three. Each step is taken between the
 *   rounded points, so rounding never accumulates and the shape is exactly
 *   the one the absolute form drew. A minus sign separates numbers on its
 *   own, so a space is written only before a non-negative one.
 */
export function toPath(polygons: Ring[][], project: Project): string {
  const out: string[] = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      const pts = ring.map(([lon, lat]) => project(lon, lat));
      if (pts.length === 0) continue;
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const fine = Math.max(maxX - minX, maxY - minY) < 20;
      const r = fine ? (v: number) => Math.round(v * 10) / 10 : Math.round;
      const kept = fine ? pts : simplify(pts, 0.5);
      /* Tenths are carried as integers so a step is exact arithmetic. */
      const k = fine ? 10 : 1;
      const num = (v: number) =>
        (fine ? String(v / 10) : String(v)).replace(/^(-?)0\./, "$1.");
      const sep = (v: number, first: boolean) =>
        first || v < 0 ? num(v) : ` ${num(v)}`;
      let d = "";
      let px = 0;
      let py = 0;
      /* A ring ends where it starts, and z already draws that last edge. */
      const [fx, fy] = kept[0];
      const [lx, ly] = kept[kept.length - 1];
      const open =
        kept.length > 1 && r(fx) === r(lx) && r(fy) === r(ly)
          ? kept.slice(0, -1)
          : kept;
      for (const [i, [x, y]] of open.entries()) {
        const ix = Math.round(r(x) * k);
        const iy = Math.round(r(y) * k);
        if (i === 0) {
          d = `M${num(ix)}${sep(iy, false)}l`;
        } else {
          const dx = ix - px;
          const dy = iy - py;
          if (dx === 0 && dy === 0) continue;
          d += `${sep(dx, d.endsWith("l"))}${sep(dy, false)}`;
        }
        px = ix;
        py = iy;
      }
      out.push(`${d.endsWith("l") ? d.slice(0, -1) : d}z`);
    }
  }
  return out.join("");
}

/** Douglas-Peucker on a closed ring: endpoints kept, iterative, no recursion. */
function simplify(pts: [number, number][], tol: number): [number, number][] {
  const n = pts.length;
  if (n < 5) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  /* A ring's first and last points coincide, so split it at the point
     farthest from the start; otherwise the base segment has no length. */
  let far = 0;
  let farD = -1;
  for (let i = 1; i < n - 1; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > farD) [far, farD] = [i, d];
  }
  keep[far] = 1;
  const stack: [number, number][] = [
    [0, far],
    [far, n - 1],
  ];
  const tol2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const dx = pts[b][0] - ax;
    const dy = pts[b][1] - ay;
    const len2 = dx * dx + dy * dy;
    let idx = -1;
    let max = tol2;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax;
      const py = pts[i][1] - ay;
      const d = len2 ? (px * dy - py * dx) ** 2 / len2 : px * px + py * py;
      if (d > max) [idx, max] = [i, d];
    }
    if (idx >= 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Parse the GeoJSON string the warehouse stores into rings. */
export function parseGeometry(geojson: string): Ring[][] {
  try {
    const g = JSON.parse(geojson) as { type: string; coordinates: unknown };
    if (g.type === "MultiPolygon") return g.coordinates as Ring[][];
    if (g.type === "Polygon") return [g.coordinates as Ring[]];
    return [];
  } catch {
    return [];
  }
}
