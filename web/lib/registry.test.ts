import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import datasetSections from "../generated/sections";
import { readSite } from "../scripts/build-registry.mjs";
import { heldObservations, indicators, manifest, table, topics } from "./data";
import type { Indicator } from "./data";
import { siteDatasets, siteIndicators } from "./registry";

describe("what each dataset tells the site", () => {
  it("gives a page to every published indicator that does not decline one", async () => {
    const published = await table<Indicator>("indicators.parquet");
    const listed = new Set((await indicators()).map((i) => i.indicator_id));
    for (const { indicator_id: id } of published)
      expect(listed.has(id), id).toBe(siteIndicators[id]?.page !== false);
    expect(listed.size).toBeGreaterThanOrEqual(89);
  });

  it("describes only datasets and indicators that are published", async () => {
    const sources = new Set(manifest().sources.map((s) => s.dataset_id));
    const ids = new Set(
      (await table<Indicator>("indicators.parquet")).map((i) => i.indicator_id),
    );
    for (const id of Object.keys(siteDatasets)) expect(sources.has(id), id).toBe(true);
    for (const id of Object.keys(siteIndicators)) expect(ids.has(id), id).toBe(true);
    // Without a short name the sources page falls back to the long title.
    for (const id of sources) expect(siteDatasets[id]?.title, id).toBeTruthy();
  });

  it("draws a page for every indicator with a view of its own", async () => {
    const drawn = datasetSections.flatMap((d) => Object.keys(d.indicatorPages ?? {}));
    const own = Object.keys(siteIndicators).filter((id) => siteIndicators[id].ownView);
    expect(drawn.sort()).toEqual(own.sort());
    const held = new Set((await heldObservations()).map((o) => o.indicator_id));
    for (const id of own) expect(held.has(id), id).toBe(true);
  });

  it("puts sections on real topics, one to an id and a place", async () => {
    const slugs = new Set((await topics()).map((t) => t.slug));
    const onTopics = datasetSections.flatMap((d) => d.topicSections ?? []);
    for (const s of onTopics) expect(slugs.has(s.topic), s.id).toBe(true);
    const keys = onTopics.map((s) => `${s.topic}/${s.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    const onPlaces = datasetSections.flatMap((d) => d.placeSections ?? []);
    expect(new Set(onPlaces.map((s) => s.id)).size).toBe(onPlaces.length);
  });
});

describe("gathering the folders", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "datasets-"));
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (folder: string, site: object) => {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    fs.writeFileSync(path.join(root, folder, "site.json"), JSON.stringify(site));
  };

  it("joins two datasets that know nothing of each other", () => {
    write("one", { indicators: { rice: { reaches: "market" } } });
    write("two", { search: [{ words: ["school"], pages: ["/indicators/x/"] }] });
    expect(readSite(root)).toEqual({
      datasets: {},
      indicators: { rice: { reaches: "market" } },
      search: [{ words: ["school"], pages: ["/indicators/x/"] }],
    });
  });

  // Git merges these without a conflict, so the gathering has to refuse them.
  it.each([
    ["a search word", { search: [{ words: ["rice"], pages: ["/a/"] }] }, "already"],
    ["an indicator", { indicators: { rice: {} } }, "already described"],
  ])("refuses %s two datasets both claim", (_, site, why) => {
    write("one", site);
    write("two", site);
    expect(() => readSite(root)).toThrow(`web/datasets/two/site.json`);
    expect(() => readSite(root)).toThrow(why);
  });

  it("refuses a misspelt key or level rather than ignoring it", () => {
    write("one", { indicators: { rice: { ownview: true } } });
    expect(() => readSite(root)).toThrow('unknown key "ownview"');
    write("one", { indicators: { rice: { reaches: "ward" } } });
    expect(() => readSite(root)).toThrow('rice reaches "ward"');
  });
});
