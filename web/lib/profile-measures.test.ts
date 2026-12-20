import { expect, it } from "vitest";
import profiles from "../generated/profile-measures.json";
import { censusShare } from "./breakdowns";
import { numericAt, observations, onSpine, places } from "./data";
import { difference, peersForPlace, profileName, rate } from "./profile-measures";

it("matches the census tables behind all eight overview measures", async () => {
  const obs = await observations();
  const spine = (await places()).filter(onSpine);
  const byId = new Map(profiles.map((p) => [p.id, p]));
  expect(byId.size).toBe(838);
  for (const p of spine) {
    const row = byId.get(p.place_id)!;
    for (const [key, id] of [
      ["water", "households_by_drinking_water"],
      ["internet", "households_by_facility"],
      ["lighting", "households_by_lighting"],
      ["work", "population_by_economic_activity"],
      ["abroad", "absent_population_by_reason"],
    ] as const) {
      const share = censusShare(id, numericAt(obs, row.id, id), 2021);
      expect(row.values[key], row.name + " " + key).toEqual([
        share?.count,
        share?.total,
      ]);
    }
    for (const sex of ["all", "female", "male"] as const) {
      const cell = (id: string) =>
        numericAt(obs, row.id, id).find(
          (o) =>
            o.period_start.startsWith("2021-") &&
            o.status === "actual" &&
            o.dimension_key === "sex=" + sex,
        )?.value_numeric;
      expect(row.values[sex === "all" ? "literacy" : sex]).toEqual([
        cell("literate_population"),
        cell("population_5plus"),
      ]);
    }
  }
}, 20000);

it("distinguishes same-name places and searches within a geographic level", () => {
  const local = profiles.find((r) => r.name === "Simkot")!;
  const district = profiles.find((r) => r.name === "Humla")!;
  expect(peersForPlace(profiles, local, "")).toHaveLength(752);
  expect(peersForPlace(profiles, district, "")).toHaveLength(76);
  expect(peersForPlace(profiles, local, "नाम्खा").map((r) => r.name)).toContain(
    "Namkha",
  );
  expect(peersForPlace(profiles, district, "Kathmandu").map(profileName)).toEqual([
    "Kathmandu District",
  ]);
  expect(peersForPlace(profiles, local, "Kathmandu").map(profileName)).toContain(
    "Kathmandu Metropolitan City",
  );
  expect(
    profiles.filter(
      (r) => r.level === 3 && r.name === r.parent && profileName(r) !== r.name,
    ),
  ).toHaveLength(14);
  expect(
    difference(
      rate(local, "literacy"),
      rate(district, "literacy"),
      profileName(district),
    ),
  ).toBe("2.6 percentage points above Humla District.");
  expect(difference(52.03, 52, "Nepal")).toBe("Within 0.1 percentage point of Nepal.");
  expect(difference(51, 52, "Nepal")).toBe("1.0 percentage point below Nepal.");
});
