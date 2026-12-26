import { describe, expect, it } from "vitest";
import { censusYears } from "./earlier-census";

describe("censusYears", () => {
  it("names both censuses for the six measures drawn for 2011", () => {
    for (const id of [
      "population",
      "population_5plus",
      "literacy_rate",
      "literate_population",
      "households",
      "absent_population_abroad",
    ]) {
      expect(censusYears(id), id).toEqual([2011, 2021]);
    }
  });

  it("claims no earlier census for a measure shown for 2021 alone", () => {
    for (const id of ["households_by_toilet", "population_by_disability"]) {
      expect(censusYears(id), id).toBeNull();
    }
    expect(censusYears("poverty_rate")).toBeNull();
  });
});
