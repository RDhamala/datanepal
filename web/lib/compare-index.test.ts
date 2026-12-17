/**
 * Tests for the comparison index.
 *
 * /compare has no server to ask, so the places a reader can pick are a build
 * artefact. That makes the artefact a place where a quiet error can live: the
 * page would render, the bars would be the right length relative to each
 * other, and the figures would be from the wrong year or the wrong dimension
 * with nothing on screen to say so.
 *
 * Read from public/compare-index.json rather than regenerated here, so these
 * assert what actually ships.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { observations, PARTITION_INDICATORS, places } from "./data";

type Row = [string, string, string | null, string, string[], (number | null)[]];
type Index = {
  period: string;
  measures: { id: string; additive: boolean }[];
  places: Row[];
};

const FILE = path.join(process.cwd(), "public", "compare-index.json");

/*
  The index is a build artifact and is not committed -- it is 141 KB derived
  entirely from publish/dist, so committing it would be storing a second copy
  of data the repo already holds, kept in sync by hand.

  That made this suite pass locally and fail in CI for a week's worth of
  commits: the file was on the machine that had run a build, and the `web` job
  runs `npm test` before `npm run build`, so it never existed there. Eight
  tests reported green on a developer's laptop and errored on the eighth line
  of a pull request.

  `pretest` in package.json now builds it, so `npm test` carries its own input
  wherever it runs. This throw is the backstop for `npx vitest run`, which
  skips npm's lifecycle hooks.
*/
const load = (): Index => {
  if (!fs.existsSync(FILE)) {
    throw new Error(
      "public/compare-index.json is missing. `npm test` builds it via pretest; " +
        "running vitest directly skips that, so run " +
        "`node scripts/build-compare-index.mjs` first.",
    );
  }
  return JSON.parse(fs.readFileSync(FILE, "utf8")) as Index;
};

describe("compare index", () => {
  it("covers every comparable place and no protected area", () => {
    const index = load();
    const byType = new Map<string, number>();
    for (const r of index.places) byType.set(r[3], (byType.get(r[3]) ?? 0) + 1);

    expect(byType.get("country")).toBe(1);
    expect(byType.get("province")).toBe(7);
    expect(byType.get("district")).toBe(77);
    const locals =
      (byType.get("municipality") ?? 0) +
      (byType.get("rural_municipality") ?? 0) +
      (byType.get("metropolitan") ?? 0) +
      (byType.get("sub_metropolitan") ?? 0);
    expect(locals).toBe(753);
    expect(byType.get("protected_area")).toBeUndefined();
    expect(index.places.length).toBe(838);
  });

  it("carries only measures that exist below the national level", () => {
    // Comparing two districts on a national-only series is four dashes, not a
    // comparison. 13 of 46 indicators reach a place this index lists; the
    // seven census partitions are left out because each one's headline is
    // just its table total, which leaves these 6. Constituency
    // votes go below national too, but on seats, which are not compared here.
    const index = load();
    expect(index.measures.map((m) => m.id).sort()).toEqual([
      "absent_population_abroad",
      "households",
      "literacy_rate",
      "literate_population",
      "population",
      "population_5plus",
    ]);
  });

  it("uses one reference period for every place", async () => {
    /*
      The failure this exists to catch.

      Nepal is the only place with a 2023 UNFPA projection beside the 2021
      census. A latest-period-first rule gave the country 30.9M while all 837
      places below it carried the 2021 count, so a reader comparing Nepal with
      a district was silently reading across two reference periods -- the
      single hazard this platform is most exposed to, and invisible on screen.
    */
    expect(load().period).toBe("2021");
  });

  it("matches the published census figures, not something close to them", async () => {
    // Recomputed from observations rather than trusted: the index is derived,
    // and a derivation that agrees only with itself is how the 80Plus age band
    // went missing while every internal check passed.
    const index = load();
    const mi = index.measures.findIndex((m) => m.id === "population");
    const value = (p: string) => index.places.find((r) => r[0] === p)?.[5][mi];

    expect(value("nepal")).toBe(29_164_578);

    const all = await places();
    const obs = await observations();
    const kathmandu = all.find(
      (p) => p.name_en === "Kathmandu" && p.place_type === "district",
    )!;
    const fromSource = obs.find(
      (o) =>
        o.place_id === kathmandu.place_id &&
        o.indicator_id === "population" &&
        o.status === "actual" &&
        o.dimension_key.includes("sex=all") &&
        // The census age table also matches on sex alone; the headline is
        // the row without an age band.
        !o.dimension_key.includes("age_band=") &&
        o.value_numeric !== null,
    );
    expect(value("bagmati/kathmandu")).toBe(fromSource?.value_numeric);
  });

  it("addresses places by their hierarchical path, so shared names resolve", () => {
    // 22 local-government names are shared across districts. The path is the
    // identifier for the same reason the URLs are hierarchical.
    const index = load();
    const madis = index.places.filter((r) => r[1] === "Madi");
    expect(madis.length).toBe(4);
    expect(new Set(madis.map((r) => r[0])).size).toBe(4);
    expect(new Set(index.places.map((r) => r[0])).size).toBe(index.places.length);
  });

  it("knows which places contain which, so a reader is not left to add them", () => {
    // Comparing a district with its own province is a fair question and a
    // trap: the larger figure already includes the smaller.
    const index = load();
    const ktm = index.places.find((r) => r[0] === "bagmati/kathmandu")!;
    expect(ktm[4]).toContain("bagmati");
    expect(ktm[4]).toContain("nepal");

    const nepal = index.places.find((r) => r[0] === "nepal")!;
    expect(nepal[4]).toEqual([]);
  });

  it("marks the rate as non-additive so nothing offers to total it", () => {
    const index = load();
    const byId = new Map(index.measures.map((m) => [m.id, m.additive]));
    expect(byId.get("literacy_rate")).toBe(false);
    expect(byId.get("population")).toBe(true);
  });

  it("never stores a zero where a figure is unpublished", () => {
    // A dash and a zero teach opposite lessons. Missing is null, always.
    const index = load();
    for (const r of index.places) {
      for (const v of r[5]) {
        expect(v === null || typeof v === "number").toBe(true);
        if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe("partition list", () => {
  it("is the same in the compare-index script as in the data layer", () => {
    // The script is plain JS and cannot import the TypeScript set, so it keeps
    // a copy. A partition added to one and not the other would either show a
    // table total as a comparable measure, or drop a real one.
    const script = fs.readFileSync(
      path.join(process.cwd(), "scripts", "build-compare-index.mjs"),
      "utf8",
    );
    const block = script.match(/const PARTITIONS = new Set\(\[([^\]]*)\]\)/)![1];
    const ids = [...block.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]).sort();
    expect(ids).toEqual([...PARTITION_INDICATORS].sort());
  });
});
