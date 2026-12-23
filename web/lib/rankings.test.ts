import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import profiles from "@/generated/profile-measures.json";
import { breakdowns } from "./breakdowns";
import { directory } from "./profile-directory";
import { rate, type Measure, type ProfileRow } from "./profile-measures";
import {
  rankAll,
  rankMeasures,
  selectRows,
  type RankData,
  type RankIndex,
  type RankPlaces,
} from "./rankings";

const read = <T>(name: string) =>
  JSON.parse(
    fs.readFileSync(path.join("generated", "rankings", name + ".json"), "utf8"),
  ) as T;
const places = read<RankPlaces>("places");
const index = read<RankIndex>("index");
const measures = rankMeasures(index, breakdowns);
const ranked = (id: string, option?: string) => {
  const m = measures.find((x) => x.id === id)!;
  return rankAll(
    places,
    read<RankData>(id),
    m.options.findIndex((o) => o.id === (option ?? m.first)),
  );
};
const all = { order: "high", province: "", query: "" } as const;

describe("the rankings", () => {
  it("offer every indicator on the place pages and nothing else", () => {
    expect(index.map((i) => i.id).sort()).toEqual(directory.map((d) => d.id).sort());
    // Uncertain or unevenly recorded, so never put in order (ADR-0017, 0018).
    for (const id of [
      "poverty_rate",
      "people_in_poverty",
      "health_facilities",
      "disaster_deaths",
      "disaster_incidents",
      "rainfall_annual",
    ])
      expect(measures.some((m) => m.id === id)).toBe(false);
  });

  it("cover all 753 local governments for every option", () => {
    expect(places.locals.length).toBe(753);
    for (const m of measures) {
      const data = read<RankData>(m.id);
      expect(data.cols.length, m.id).toBe(m.options.length);
      const folded = /mother_tongue|caste/.test(m.id);
      m.options.forEach((o, i) => {
        const { rows, ranked: n, nepal } = rankAll(places, data, i);
        expect(rows.length).toBe(753);
        if (!folded) expect(n, m.id + "/" + o.id).toBe(753);
        expect(Number.isFinite(nepal)).toBe(true);
        if (m.unit === "share" || m.unit === "percent")
          expect(rows.every((r) => (r.value ?? 0) >= 0 && (r.value ?? 0) <= 100)).toBe(
            true,
          );
      });
    }
  });

  it("match the 2021 census", () => {
    const { rows, nepal } = ranked("population");
    expect(nepal).toBe(29164578);
    expect(rows.reduce((n, r) => n + r.value!, 0)).toBe(28925480);
    const [first, second] = selectRows(places, rows, all);
    expect([first.name, first.rank, first.href]).toEqual([
      "Kathmandu",
      1,
      "/np/bagmati/kathmandu/kathmandu/",
    ]);
    expect(second.name).toBe("Pokhara");
    expect(ranked("literacy_rate").nepal.toFixed(1)).toBe("76.2");
  });

  it("print the same figure as each place's own page", () => {
    const own = new Map(
      (profiles as unknown as ProfileRow[])
        .filter((p) => p.level === 3)
        .map((p) => [[p.name, p.parent, p.type].join("|"), p]),
    );
    const pairs: [string, string, Measure][] = [
      ["literacy_rate", "all", "literacy"],
      ["literacy_rate", "female", "female"],
      ["population_by_disability", "any", "disability"],
      ["households_by_toilet", "any", "toilet"],
      ["households_by_female_property", "any", "property"],
      ["households_by_facility", "internet", "internet"],
      ["population_by_industry", "agriculture", "farm"],
      ["absent_population_by_reason", "salary_wage_job", "abroad"],
    ];
    for (const [id, option, measure] of pairs)
      for (const r of ranked(id, option).rows) {
        const [name, , district, type] = places.locals[r.at];
        const p = own.get([name, places.districts[district][0], type].join("|"))!;
        expect(r.value!, id + " " + r.href).toBeCloseTo(rate(p, measure), 6);
      }
  });

  it("sort both ways, keep national ranks within a province, and find by name", () => {
    const { rows } = ranked("literacy_rate");
    const high = selectRows(places, rows, all);
    const low = selectRows(places, rows, { ...all, order: "low" });
    expect(high[0].value).toBe(low.at(-1)!.value);
    const karnali = selectRows(places, rows, { ...all, province: "karnali" });
    expect(karnali.length).toBe(79);
    expect(karnali[0].rank).toBeGreaterThan(1);
    expect(selectRows(places, rows, { ...all, query: "humla" }).length).toBe(7);
    expect(
      selectRows(places, rows, { ...all, query: "सिमकोट" }).map((r) => r.name),
    ).toEqual(["Simkot"]);
  });

  it("never rank a place whose group is under ten people", () => {
    const { rows, ranked: n } = ranked("population_by_mother_tongue", "sherpa");
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(753);
    expect(selectRows(places, rows, { ...all, order: "low" }).length).toBe(n);
    expect(selectRows(places, rows, { ...all, order: "az" }).length).toBe(753);
    expect(rows.every((r) => (r.value === undefined) === (r.rank === undefined))).toBe(
      true,
    );
  });
});
