import { describe, expect, it } from "vitest";
import { citeIndicator, citePlace, copied } from "./cite";
import { datasetsOf, indicators, indicatorSlug, producerOf } from "./data";

const nso = {
  publisher: "National Statistics Office",
  vintage: "2021",
  licence: "nso-official-statistics",
  retrieved: "2026-12-01",
  acquired_indirectly: false,
  acquired_from: "National Statistics Office",
};

describe("citations", () => {
  it("names DataNepal, the page and the census for a place", () => {
    const c = citePlace("Kathmandu District", "/np/bagmati/kathmandu/");
    expect(copied(c, new Date(2026, 11, 23))).toBe(
      "DataNepal, “Kathmandu District”. 2021 census figures: National Statistics Office, Nepal. https://datanepal.org/np/bagmati/kathmandu/ (accessed 23 December 2026)",
    );
  });

  it("names who produced a figure and where it was obtained", () => {
    const via = {
      ...nso,
      vintage: "2018-2026",
      acquired_indirectly: true,
      acquired_from: "Nepal Rastra Bank",
    };
    expect(citeIndicator("GDP", [via], "/indicators/gdp/").text).toBe(
      "DataNepal, “GDP”. Original source: National Statistics Office, via Nepal Rastra Bank (2018–2026).",
    );
    expect(citeIndicator("GDP", [nso, via], "/indicators/gdp/").text).toContain(
      "Original sources: National Statistics Office (2021); National",
    );
  });

  it("uses the wording a licence dictates", () => {
    const adb = { ...nso, licence: "adb-kidb-terms" };
    expect(citeIndicator("GDP", [adb], "/indicators/gdp/").text).toContain(
      "from Asian Development Bank: Key Indicators Database Online (https://kidb.adb.org), accessed 2026-12-01",
    );
  });

  it("has a source for every indicator page", async () => {
    for (const i of await indicators()) {
      const sources = (await datasetsOf([i.indicator_id])).map(producerOf);
      expect(sources.length, i.indicator_id).toBeGreaterThan(0);
      expect(sources, i.indicator_id).not.toContain(null);
      expect(indicatorSlug(i.indicator_id)).toBeTruthy();
    }
  });
});
