// Read-only verification of a specific Cloudflare Pages release, with no credentials.
// More than one SHA means any of them is acceptable, because no file the site is
// built from changed between them. Every page must still be on the same one.
const [origin, ...accepted] = process.argv.slice(2);
if (!origin || !accepted.length || !accepted.every((sha) => /^[a-f0-9]{40}$/.test(sha))) {
  throw new Error(
    "Usage: node scripts/check-live.mjs https://datanepal.org <full deployed commit SHA> [another SHA...]",
  );
}
let revision;
const base = new URL(origin);
const assets = new Set();
async function get(path, status = 200) {
  const response = await fetch(new URL(path, base), {
    signal: AbortSignal.timeout(15000),
    redirect: "manual",
    cache: "no-store",
  });
  if (response.status !== status) throw new Error(path + " returned " + response.status);
  return response;
}
for (const [path, marker] of [
  ["/", 'aria-label="Districts of Nepal"'],
  ["/system/", "Design system"],
  ["/indicators/literacy-rate/", "Literacy"],
  ["/indicators/", "/indicators/literacy-rate/"],
  ["/compare/", 'id="compare-add"'],
  ["/rankings/", 'class="rankings-list"'],
  ["/datasets/", "nso-nphc-2021"],
  ["/np/bagmati/kathmandu/", "Kathmandu"],
  ["/np/karnali/humla/simkot/", "Simkot"],
]) {
  const html = await (await get(path)).text();
  const tag = html.match(/<meta [^>]*name="datanepal-revision"[^>]*>/)?.[0];
  const actual = tag?.match(/content="([a-f0-9]{40})"/)?.[1] ?? "missing";
  if (revision ? actual !== revision : !accepted.includes(actual)) {
    const expected = revision ?? accepted.join(" or ");
    throw new Error("Unexpected revision at " + path + ": " + actual + ", expected " + expected);
  }
  revision = actual;
  if (!html.includes('class="dn-top"') || !html.includes('href="/about/#maps"')) {
    throw new Error("Missing classic footer at " + path);
  }
  if (!html.includes(marker)) throw new Error("Missing content at " + path);
  for (const match of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+?\.(?:css|js))"/g)) {
    assets.add(match[1]);
  }
  console.log("Verified", path);
}
if (!assets.size) throw new Error("No static scripts or styles found");
for (const asset of assets) {
  const response = await get(asset);
  const mime = response.headers.get("content-type") ?? "";
  if (!(asset.endsWith(".css") ? mime.includes("text/css") : mime.includes("javascript"))) {
    throw new Error("Bad content type at " + asset);
  }
  await response.arrayBuffer();
}
await get("/release-missing-page/", 404);
const alias = await get("/sources/", 301);
if (new URL(alias.headers.get("location"), base).href !== new URL("/datasets/", base).href) {
  throw new Error("Wrong Sources redirect");
}
console.log("Release verified", revision, assets.size, "assets");
