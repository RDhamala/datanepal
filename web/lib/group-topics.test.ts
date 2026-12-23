import { describe, expect, it } from "vitest";
import groups from "../generated/groups/religion.json";
import home from "../generated/home.json";
import locals from "../generated/home-local.json";
import { groupRows, groupShare, groupTopics, type GroupData } from "./group-topics";

const religion = groups as GroupData;
const places = [...home, ...locals];
const rowsAt = (path: string) => {
  const place = places.find((p) => p.path === path)!;
  return groupRows(religion, place.id, place.values[5])!;
};

describe("religion in the homepage reader", () => {
  it("has a table that sums to the census population in all 838 places", () => {
    expect(places).toHaveLength(838);
    const missing = places.filter((p) => !groupRows(religion, p.id, p.values[5]));
    expect(missing.map((p) => p.path)).toEqual([]);
  });

  it("carries NSO's published figures for Nepal and Kathmandu city", () => {
    const nepal = rowsAt(home.find((p) => p.level === 0)!.path);
    expect(nepal.map((r) => [r.name, r.people])).toEqual([
      ["Hindu", 23677744],
      ["Bouddha", 2393549],
      ["Islam", 1483066],
      ["Kirat", 924204],
      ["Christian", 512313],
      ["Prakriti", 102048],
      ["Bon", 67223],
      ["Jain", 2398],
      ["Sikha", 1496],
      ["Bahai", 537],
    ]);
    expect(rowsAt("bagmati/kathmandu/kathmandu").at(-1)).toEqual({
      name: "Bahai",
      people: 16,
    });
  });

  it("keeps Simkot's small groups and zeros as NSO publishes them", () => {
    const simkot = Object.fromEntries(
      rowsAt("karnali/humla/simkot").map((r) => [r.name, r.people]),
    );
    expect(simkot).toMatchObject({ Hindu: 9695, Bouddha: 2154, Kirat: 3, Islam: 0 });
    expect(Object.keys(simkot)).toHaveLength(10);
  });

  it("splits every place into women and men", () => {
    const count = (id: string, population: number, sex: "Women" | "Men") =>
      groupRows(religion, id, population, sex)!.reduce((n, r) => n + r.people, 0);
    for (const p of places) {
      const [women, men] = [
        count(p.id, p.values[5], "Women"),
        count(p.id, p.values[5], "Men"),
      ];
      expect(women + men).toBe(p.values[5]);
    }
    const nepal = home.find((p) => p.level === 0)!;
    expect(count(nepal.id, nepal.values[5], "Women")).toBe(14911027);
    expect(groupRows({ ...religion, split: false }, nepal.id, 1, "Women")).toBeNull();
  });

  it("refuses a table that does not match the population", () => {
    expect(groupRows(religion, home[0].id, home[0].values[5] + 1)).toBeNull();
    expect(groupRows(religion, "missing", 1)).toBeNull();
  });

  it("lists a remainder last however large it is", () => {
    const data = {
      names: ["Others", "A", "B"],
      split: false,
      places: { x: [0, 90, 1, 8, 2, 2] },
    };
    expect(groupRows(data, "x", 100, "All", "Others")!.map((r) => r.name)).toEqual([
      "A",
      "B",
      "Others",
    ]);
  });

  it("does not round a small group to nothing", () => {
    expect(groupShare(537, 29164578)).toBe("<0.1%");
    expect(groupShare(0, 100)).toBe("0.0%");
  });

  it("gives each topic its own address", () => {
    expect(new Set(groupTopics.map((t) => t.id)).size).toBe(groupTopics.length);
  });
});
