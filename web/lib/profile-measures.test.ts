import { describe, expect, it } from "vitest";
import { competitionRanks } from "./ranks";
import profiles from "../generated/profile-measures.json";
import { censusShare } from "./breakdowns";
import { numericAt, observations, onSpine, places } from "./data";
import {
  difference,
  peersForPlace,
  profileName,
  rankAmong,
  rate,
  type ProfileRow,
} from "./profile-measures";

it("matches the census tables behind the overview measures", async () => {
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
      ["farm", "population_by_industry"],
      ["property", "households_by_female_property"],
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

describe("rankAmong", () => {
  const row = (id: string, level: number, literacy?: [number, number]): ProfileRow =>
    ({
      id,
      level,
      name: id,
      parent: "",
      type: "",
      ne: null,
      aliases: [],
      values: { literacy: literacy ?? [] },
    }) as unknown as ProfileRow;
  // Shares 0.9, 0.8, 0.8, 0.5, 0.2 among five districts, plus a province
  // that must not be counted among them.
  const rows = [
    row("a", 2, [9, 10]),
    row("b", 2, [8, 10]),
    row("c", 2, [16, 20]),
    row("d", 2, [5, 10]),
    row("e", 2, [2, 10]),
    row("p", 1, [10, 10]),
    row("x", 2),
  ];
  const at = (id: string) =>
    rankAmong(
      rows,
      rows.find((r) => r.id === id)!,
      "literacy",
    );

  it("names the ends plainly and counts only places of the same level", () => {
    expect(at("a")?.text).toBe("Rank 1 of 5 districts");
    expect(at("e")?.text).toBe("Rank 5 of 5 districts");
    expect(at("p")?.text).toBe("Rank 1 of 1 provinces");
  });

  it("gives tied places the same rank, compared on the exact share", () => {
    expect(at("b")).toMatchObject({ rank: 2, short: "Rank 2 of 5" });
    expect(at("c")).toMatchObject({ rank: 2, short: "Rank 2 of 5" });
  });

  it("agrees with the map for ties, missing values and zero", () => {
    const ranks = competitionRanks([
      { id: "d", value: 0.5 },
      { id: "a", value: 0.9 },
      { id: "b", value: 0.8 },
      { id: "c", value: 0.8 },
      { id: "x" },
      { id: "e", value: 0 },
    ]);
    expect(ranks.size).toBe(5);
    for (const [id, rank] of ranks) expect(at(id)?.rank).toBe(rank);
  });

  it("keeps the same direction below the midpoint", () => {
    expect(at("d")?.short).toBe("Rank 4 of 5");
  });

  it("returns nothing for a place without the figure, or for Nepal", () => {
    expect(at("x")).toBeNull();
    expect(rankAmong(rows, row("np", 0, [1, 2]), "literacy")).toBeNull();
  });

  it("ranks against all 77 districts and 753 local governments", () => {
    const all = profiles as unknown as ProfileRow[];
    const of = (level: number) =>
      rankAmong(
        all,
        all.find((r) => r.level === level)!,
        "literacy",
      )?.of;
    expect(of(1)).toBe(7);
    expect(of(2)).toBe(77);
    expect(of(3)).toBe(753);
  });
});
