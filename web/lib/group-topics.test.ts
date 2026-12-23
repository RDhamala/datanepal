import { describe, expect, it } from "vitest";
import groups from "../generated/groups/religion.json";
import castes from "../generated/groups/caste-ethnicity.json";
import attendance from "@/generated/groups/school-attendance.json";
import industries from "../generated/groups/industry.json";
import tongues from "../generated/groups/mother-tongue.json";
import home from "../generated/home.json";
import locals from "../generated/home-local.json";
import { groupLoaders, groupRows, groupShare, type GroupData } from "./group-data";
import { groupTopics } from "./group-topics";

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

describe.each([
  [
    "population_by_mother_tongue",
    tongues as GroupData,
    126,
    "Nepali",
    13084457,
    "Khash",
  ],
  [
    "population_by_caste_ethnicity",
    castes as GroupData,
    145,
    "Kshetri",
    4796995,
    "Bhote",
  ],
])("%s", (id, data, groupCount, largest, people, inSimkot) => {
  const topic = groupTopics.find((t) => t.id === id)!;
  const at = (p: (typeof places)[number], sex: "All" | "Women" | "Men" = "All") =>
    groupRows(data, p.id, p.values[5], sex, topic.residual);

  it("sums to the census population in all 838 places, women and men included", () => {
    for (const p of places) {
      const sum = (sex: "All" | "Women" | "Men") =>
        at(p, sex)?.reduce((n, r) => n + r.people, 0);
      expect(sum("All"), p.path).toBe(p.values[5]);
      expect(sum("Women")! + sum("Men")!, p.path).toBe(p.values[5]);
    }
  });

  it("carries every category NSO publishes for Nepal", () => {
    const nepal = at(home.find((p) => p.level === 0)!)!;
    expect(nepal).toHaveLength(groupCount);
    expect(nepal[0]).toEqual({ name: largest, people });
    expect(nepal.at(-1)!.name).toBe("Others");
  });

  it("never lists a named group under ten, and keeps Others last", () => {
    for (const p of places) {
      const rows = at(p)!;
      expect(rows.at(-1)!.name, p.path).toBe("Others");
      expect(
        rows.slice(0, -1).every((r) => r.people >= 10),
        p.path,
      ).toBe(true);
    }
    const simkot = at(places.find((p) => p.path === "karnali/humla/simkot")!)!;
    expect(simkot.map((r) => r.name)).toContain(inSimkot);
  });
});

it("has a data file for every topic offered", () => {
  expect(Object.keys(groupLoaders)).toEqual(groupTopics.map((t) => t.id));
});

describe("work by industry", () => {
  const data = industries as GroupData;
  const topic = groupTopics.find((t) => t.id === "population_by_industry")!;
  it("sums to the people who worked in all 838 places, women and men included", () => {
    for (const p of places) {
      const sum = (sex: "All" | "Women" | "Men") =>
        groupRows(data, p.id, p.workers, sex, topic.residual)?.reduce(
          (n, r) => n + r.people,
          0,
        );
      expect(sum("All"), p.path).toBe(p.workers);
      expect(sum("Women")! + sum("Men")!, p.path).toBe(p.workers);
      expect(p.workers).toBeLessThan(p.values[5]);
    }
  });
  it("carries NSO's national figures, with unstated answers last", () => {
    const nepal = home.find((p) => p.level === 0)!;
    const rows = groupRows(data, nepal.id, 14983310, "All", topic.residual)!;
    expect(rows).toHaveLength(22);
    expect(rows[0]).toEqual({
      name: "Agriculture, forestry and fishing",
      people: 8586563,
    });
    expect(rows.at(-1)).toEqual({ name: "Not stated", people: 10093 });
  });
});

describe("school attendance", () => {
  const data = attendance as GroupData;
  const topic = groupTopics.find((t) => t.id === "population_by_school_attendance")!;
  it("sums to the children aged 5 to 14 in all 838 places, girls and boys included", () => {
    for (const p of places) {
      const sum = (sex: "All" | "Women" | "Men") =>
        groupRows(data, p.id, p.children, sex, topic.residual)?.reduce(
          (n, r) => n + r.people,
          0,
        );
      expect(sum("All"), p.path).toBe(p.children);
      expect(sum("Women")! + sum("Men")!, p.path).toBe(p.children);
      expect(p.children).toBeLessThan(p.values[5]);
    }
  });
  it("carries NSO's national figures, with unstated answers last", () => {
    const nepal = home.find((p) => p.level === 0)!;
    expect(groupRows(data, nepal.id, 5676292, "All", topic.residual)).toEqual([
      { name: "Attending school", people: 5177561 },
      { name: "Never attended", people: 308238 },
      { name: "Attended before", people: 183819 },
      { name: "Not stated", people: 6674 },
    ]);
  });
});
