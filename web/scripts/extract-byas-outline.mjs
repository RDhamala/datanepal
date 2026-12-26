// Regenerate only when reviewing the boundary source. Normal builds stay offline.
// Open Knowledge Nepal, LocalBoundaries, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
// https://github.com/openknowledgenp/localboundaries/blob/54f496a289670ab4fd781d8191c12a0f4cad7c15/public/data/local-level/sudurpashchim.geojson
// Run: node web/scripts/extract-byas-outline.mjs /path/to/sudurpashchim.geojson
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  "86a960de623e36798fdd8ffa3b358138e04c6b9c92878038c3d66d86b0581dab",
  "Use the pinned OK Nepal file, or review the joins before updating the digest",
);
const features = JSON.parse(bytes).features.filter(
  ({ properties: p }) =>
    p.STATE_CODE === 7 && p.DISTRICT === "DARCHULA" && p.GaPa_NaPa === "Byas",
);
assert.equal(features.length, 1);
const { geometry } = features[0];
assert.equal(geometry.type, "Polygon");
const ring = geometry.coordinates[0];
// Shared vertices in the three OCHA exterior rings. Snap only the endpoints.
const east = [81.09819, 30.10013];
const west = [80.81677, 30.09487];
function nearest([lon, lat]) {
  const offsets = ring.map(([x, y]) => Math.hypot(x - lon, y - lat));
  const best = Math.min(...offsets);
  assert.ok(best < 0.002);
  return offsets.indexOf(best);
}
const arc = ring
  .slice(nearest(east) + 1, nearest(west))
  .map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);
assert.equal(arc.length, 433);
assert.ok(arc.some(([x, y]) => x < 80.62 && y > 30.47));
const file = new URL("../lib/byas-outline.json", import.meta.url);
writeFileSync(
  file,
  "[\n  " + [east, ...arc, west].map((p) => JSON.stringify(p)).join(",\n  ") + "\n]\n",
);
