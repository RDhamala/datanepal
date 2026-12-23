import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import profiles from "../generated/profile-measures.json";
import { directory, headline, period, type Breakdown } from "./profile-directory";
import { homes, people, rate } from "./profile-measures";

function tablesFor(id: string): Breakdown[] {
  return JSON.parse(
    fs.readFileSync(
      path.join(process.cwd(), "generated", "profiles", id + ".json"),
      "utf8",
    ),
  );
}

it("provides every indicator and a finite benchmark for each profile", () => {
  const ids = directory.map((i) => i.id).sort();
  expect(new Set(ids).size).toBe(29);
  const places = profiles.filter((p) => p.level >= 2);
  expect(places.filter((p) => p.level === 2)).toHaveLength(77);
  expect(places.filter((p) => p.level === 3)).toHaveLength(753);
  for (const place of places) {
    const tables = tablesFor(place.id);
    expect([...new Set(tables.map((t) => t.id))].sort(), place.name).toEqual(ids);
    expect(
      [...homes, ...people].every((m) => rate(place, m) >= 0 && rate(place, m) <= 100),
      place.name,
    ).toBe(true);
  }
});

it("keeps the Dhading census separate from projections and private households", () => {
  const place = profiles.find((p) => p.level === 2 && p.name === "Dhading")!;
  const tables = tablesFor(place.id).sort((a, b) => b.start.localeCompare(a.start));
  const item = directory.find((i) => i.id === "population")!;
  expect(headline(item, tables, place).value).toBe("325,710");
  const projection = tables.find(
    (t) => t.id === "population" && t.start.startsWith("2023"),
  )!;
  expect(period(projection)).toBe("2023 projection");
  expect(projection.rows[0].all).toBe(337869);
  expect(place.values.disability).toEqual([9017, 325710]);
  expect(place.values.toilet).toEqual([81346, 83622]);
  expect(place.values.wood).toEqual([51745, 83622]);
});

it("distinguishes fiscal allocations, releases and expenditure in the same year", () => {
  const place = profiles.find((p) => p.level === 2 && p.name === "Dhading")!;
  const budget = tablesFor(place.id).filter(
    (t) => t.start.startsWith("2024") && t.unit === "npr_current",
  );
  expect(budget.map(period).sort()).toEqual([
    "Allocated · FY 2081/82",
    "Released · FY 2081/82",
    "Spent · FY 2081/82",
  ]);
});
