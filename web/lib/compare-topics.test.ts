import { describe, expect, it } from "vitest";
import {
  compareGroups,
  disasterView,
  healthRate,
  largestGroup,
  loadTopics,
  povertyVerdict,
  shareComparisons,
  topicsFor,
} from "./compare-topics";
import { disastersFor, healthFor, rainfallFor } from "./data";
import { groupLoaders } from "./group-data";
import { groupTopics } from "./group-topics";
import type { Place } from "./place-stories";
import wide from "../generated/home.json";
import locals from "../generated/home-local.json";

const all = [...wide, ...locals] as Place[];
const at = (path: string) => all.find((p) => p.path === path)!;

describe("newer topics on Compare", () => {
  it("matches the figures the place pages print, for every place", async () => {
    const loaded = await loadTopics(true);
    expect(Object.keys(loaded.figures).length).toBe(838);
    let silent = 0;
    for (const p of all) {
      const f = loaded.figures[p.id];
      const health = (await healthFor(p.id))!;
      expect([f.health[0], f.health[2], f.health[3]]).toEqual([
        health.primaryCare,
        health.government,
        health.all,
      ]);
      expect(loaded.meta.health).toBe(health.label);

      const d = await disastersFor(p.id);
      const own = p.level === 3 ? f.disasters : f.allYears;
      expect(own ?? null).toEqual(
        d && [d.total.incidents, d.total.deaths, d.total.injuries, d.total.houses],
      );
      if (!d) silent++;

      const rain = await rainfallFor(p.id);
      expect(Boolean(f.rain)).toBe(p.level !== 3);
      if (rain) {
        expect(f.rain![0]).toBeCloseTo(rain.averageYear, 1);
        expect(f.rain![1]).toBeCloseTo(rain.averageMonsoon, 1);
        expect(f.rain![2]).toBeCloseTo(rain.monsoon.at(-1)!.mm, 1);
        expect(rain.monsoon.at(-1)!.year).toBe(loaded.meta.monsoon);
      }
    }
    // The register is silent on six local governments. Never a zero.
    expect(silent).toBe(6);
  });

  it("puts a district on the same years as a local government beside it", async () => {
    const loaded = await loadTopics(true);
    const humla = at("karnali/humla");
    const simkot = at("karnali/humla/simkot");
    const mixed = disasterView([humla, simkot], loaded);
    expect(mixed.period).toBe("2018 to 2022");
    expect(mixed.rows.every((r) => r.rate === null)).toBe(true);
    const years = (await disastersFor(humla.id))!.years.filter((y) => y.year <= 2022);
    expect(mixed.rows[0].counts![1]).toBe(years.reduce((n, y) => n + y.all.deaths, 0));

    const alone = disasterView([humla, at("bagmati")], loaded);
    expect(alone.period).toBe("2018 to 2025");
    expect(alone.rows[0].rate).toBeGreaterThan(0);
  });

  it("offers rainfall only where every place has it", () => {
    const ids = (...paths: string[]) => topicsFor(paths.map(at)).map((t) => t.id);
    expect(ids("nepal", "karnali", "karnali/humla")).toContain("rainfall_annual");
    expect(ids("karnali/humla", "karnali/humla/simkot")).not.toContain(
      "rainfall_annual",
    );
  });

  it("calls two poverty rates different only when their ranges part", () => {
    const place = (name: string, poverty: number[]) =>
      ({ ...at("nepal"), name, poverty }) as Place;
    const a = place("A", [20, 15, 25]);
    expect(povertyVerdict(place("B", [28, 24, 32]), a)).toContain("no clear");
    expect(povertyVerdict(place("B", [40, 35, 45]), a)).toBe("Clearly higher than A");
    expect(povertyVerdict(place("B", [8, 5, 11]), a)).toBe("Clearly lower than A");
  });

  it("draws every place's largest group and keeps the remainder out", async () => {
    const places = [
      at("bagmati/kathmandu"),
      at("karnali/humla/simkot"),
      at("madhesh/rautahat"),
      at("koshi"),
    ];
    const loaded = await loadTopics(true);
    for (const spec of groupTopics) {
      const data = await groupLoaders[spec.id]();
      const { lines, shown, totals } = compareGroups(data, places, spec.id)!;
      expect(shown.length).toBeLessThanOrEqual(6);
      expect(shown.some((l) => l.name === spec.residual)).toBe(false);
      places.forEach((p, i) => {
        expect(lines.reduce((n, l) => n + (l.people[i] ?? 0), 0)).toBe(totals[i]);
        expect(shown.map((l) => l.name)).toContain(
          largestGroup(loaded, p, spec.id)!.name,
        );
      });
    }
  });

  it("works out shares and rates from published counts", async () => {
    const loaded = await loadTopics(false);
    const nepal = at("nepal");
    const [property, employees] = shareComparisons([nepal, at("karnali")], loaded);
    expect(property.periods[0].cells[0].text).toBe("23.9%");
    expect(employees.periods[0].cells[0].text).toBe("28.6%");
    expect(healthRate(nepal, loaded.figures[nepal.id])).toBeCloseTo(2.8, 1);
  });
});
