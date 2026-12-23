/** Check coverage against the published census and national series. */

import { describe, expect, it } from "vitest";
import { directory } from "./profile-directory";
import { coverageAtPlace, coverageByIndicator } from "./coverage";
import { siteIndicators } from "./registry";
import {
  heldObservations,
  indicators,
  observations,
  placeBySlug,
  allPlaces,
} from "./data";

const load = async () => {
  const [obs, everywhere, inds] = await Promise.all([
    observations(),
    allPlaces(),
    indicators(),
  ]);
  // As the indicators index does: the budget's, provincial GDP's and the
  // national fiscal series' fiscal years are held from observations().
  const all = [...obs, ...(await heldObservations())];
  return { coverage: coverageByIndicator(all, everywhere), inds };
};

describe("coverageByIndicator", () => {
  it("reaches exactly as deep as each dataset says it does", async () => {
    const { coverage, inds } = await load();
    /*
      Written down in web/datasets/<name>/site.json, not derived: a load that
      lost its districts would otherwise move an indicator to "national" with
      nothing to notice. Anything absent there is national and nothing below.
    */
    const declared = Object.fromEntries(
      Object.entries(siteIndicators)
        .filter(([, i]) => i.reaches)
        .map(([id, i]) => [id, i.reaches]),
    );
    const found = Object.fromEntries(
      inds
        .map((i) => [i.indicator_id, coverage.get(i.indicator_id)?.level ?? "none"])
        .filter(([, level]) => level !== "national"),
    );
    expect(found).toEqual(declared);
    expect(Object.keys(found).length).toBeGreaterThanOrEqual(36);
    const local = inds
      .map((i) => i.indicator_id)
      .filter((id) => coverage.get(id)?.level === "local");
    // Every census measure in the place directory reaches local governments.
    for (const { id } of directory) expect(local, id).toContain(id);
    // Prices belong to 25 towns, never to the places the towns lie in.
    expect(coverage.get("retail_food_price")?.level).toBe("market");
    for (const id of [
      "local_government_expenditure",
      "households_by_facility",
      "households_by_house_ownership",
      "households_by_wall_material",
      "households_by_roof_material",
      "households_by_size",
      "absent_population_by_reason",
      "absent_population_by_country",
    ]) {
      expect(coverage.get(id)?.level, id).toBe("local");
    }
    expect(coverage.get("federal_transfers_to_local_governments")?.level).toBe("local");
    expect(coverage.get("gdp_current_npr")?.level).toBe("province");
    expect(coverage.get("gdp_growth_real")?.level).toBe("national");
  });

  it("takes the deepest level an indicator reaches, not the first seen", async () => {
    const { coverage } = await load();
    // Population exists at every level, so a rule that stopped at the first
    // observation would report "national" and the map would contradict it.
    expect(coverage.get("population")?.level).toBe("local");
    expect(coverage.get("population")?.label).toBe("To local government");
  });

  it("reports a World Bank series as national with a time series", async () => {
    const { coverage } = await load();
    const inflation = coverage.get("cpi_inflation_annual");
    expect(inflation?.level).toBe("national");
    expect(inflation?.hasTimeSeries).toBe(true);
  });

  it("does not claim a time series for a single census observation", async () => {
    const { coverage } = await load();
    expect(coverage.get("literacy_rate")?.hasTimeSeries).toBe(false);
  });

  it("speaks the reader's vocabulary, not the schema's", async () => {
    const { coverage } = await load();
    for (const c of coverage.values()) {
      expect(c.label).not.toMatch(/admin_level|place_type|_/);
      expect(c.note.endsWith(".")).toBe(true);
    }
  });
});

describe("coverageAtPlace", () => {
  it("distinguishes 'national only' from 'no value here'", async () => {
    const { coverage } = await load();
    const bagmati = await placeBySlug("province", "bagmati");
    const dhading = await placeBySlug("district", "dhading", bagmati!.place_id);

    // Published nationally, not broken down: the reader should be told the
    // data exists rather than left to infer it does not.
    const national = coverageAtPlace(
      coverage.get("life_expectancy_at_birth"),
      dhading!,
      false,
    );
    expect(national.available).toBe(false);
    expect(national.note).toMatch(/Nepal only/);

    // Published at this level and present: no caveat needed.
    const present = coverageAtPlace(coverage.get("population"), dhading!, true);
    expect(present.available).toBe(true);
  });

  it("names the place when the level exists but the value does not", async () => {
    const { coverage } = await load();
    const bagmati = await placeBySlug("province", "bagmati");
    const dhading = await placeBySlug("district", "dhading", bagmati!.place_id);
    const gap = coverageAtPlace(coverage.get("population"), dhading!, false);
    expect(gap.available).toBe(false);
    expect(gap.note).toContain("Dhading");
  });

  it("is honest about an indicator with no observations at all", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const dhading = await placeBySlug("district", "dhading", bagmati!.place_id);
    expect(coverageAtPlace(undefined, dhading!, false).available).toBe(false);
  });
});
