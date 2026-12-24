import { describe, expect, it } from "vitest";
import { country, indicators, PARTITION_INDICATORS } from "./data";
import { siteIndicators } from "./registry";
import {
  dhadingProfile,
  editorialPlace,
  geographyScale,
  nationalSnapshot,
  topicCards,
} from "./editorial";

/*
  The prototype data layer, held to the same rules as production.

  These prototypes exist to be judged on composition, so the one thing that
  must not vary is whether the numbers are real.
*/

const FRAME = { maxWidth: 400, maxHeight: 300 };

describe("design-reset data", () => {
  it("counts the geography the platform actually holds", async () => {
    const s = await geographyScale();
    expect([s.provinces, s.districts, s.localGovernments]).toEqual([7, 77, 753]);
    // Each checked one by one in coverage.test.ts and registry.test.ts.
    expect(s.indicators).toBe((await indicators()).length);
    expect(s.subNationalIndicators).toBe(
      Object.values(siteIndicators).filter((i) => i.reaches).length,
    );
  });

  it("leads with the census, not the later projection", async () => {
    const pop = (await nationalSnapshot()).find((f) => f.indicatorId === "population");
    // 29,164,578 is the 2021 enumeration. 30.9M is the 2023 UNFPA projection,
    // and a latest-first rule would have put it here.
    expect(pop?.value).toBe(29_164_578);
    expect(pop?.period).toBe("2021");
    expect(pop?.rawStatus).toBe("actual");
  });

  it("gives every snapshot figure a named publisher", async () => {
    for (const f of await nationalSnapshot()) {
      expect(f.source?.publisher, f.indicatorId).toBeTruthy();
    }
  });

  it("offers no national headline where there is no aggregate", async () => {
    const topics = await topicCards();
    // Elections is dimensioned by party: the sum of seats is the size of the
    // house, not a fact about Nepal. Printing a leading party's value here is
    // the bug /indicators/ already shipped once.
    expect(topics.find((t) => t.slug === "elections")?.headline).toBeNull();
    // Empty domains are not offered at all.
    expect(topics.map((t) => t.slug)).not.toContain("geography");
    expect(topics.every((t) => t.indicatorCount > 0)).toBe(true);
  });

  it("describes Dhading with published values and a real rank", async () => {
    const d = await dhadingProfile(FRAME);
    expect(d).not.toBeNull();
    expect(d!.population?.total).toBe(325_710);
    // The 2023 projection is held from pages (HELD_DATASETS, audit F1).
    expect(d!.population?.laterEstimate).toBeNull();
    expect(d!.households?.value).toBe(83_642);
    expect(d!.localUnits).toHaveLength(13);

    // Below both parents -- the comparison the page is built around.
    const [self, province, nation] = d!.literacyBenchmarks;
    expect(self.isSelf).toBe(true);
    expect(self.value).toBeLessThan(nation.value);
    expect(nation.value).toBeLessThan(province.value);

    expect(d!.literacyRank).toMatchObject({ rank: 54, of: 77 });
  });

  it("cites only the datasets that back the page", async () => {
    const d = await dhadingProfile(FRAME);
    // The census alone, not a site-wide inventory: the held 2023
    // projection backs nothing on the page, so it is not cited.
    expect(d!.sources.map((s) => s.dataset_id).sort()).toEqual(["nso-nphc-2021"]);
  });
});

describe("Nepal's every-domain panel", () => {
  it("shows measures, never a breakdown table's total as a headline", async () => {
    const np = await country();
    const data = await editorialPlace(np!, FRAME);
    const partitionNames = new Set(
      (await indicators())
        .filter((i) => PARTITION_INDICATORS.has(i.indicator_id))
        .map((i) => i.name_en),
    );
    const labels = data.nationalTopics.flatMap((t) => t.figures.map((f) => f.label));
    expect(labels.length).toBeGreaterThan(0);
    // Before: "Absent population abroad by destination 2,190,592" beside
    // "...by reason 2,190,592", both only the table's base.
    expect(labels.filter((l) => partitionNames.has(l))).toEqual([]);
  });
});
