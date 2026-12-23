/** Population projections, against the figures NSO's report prints. */

import { describe, expect, it } from "vitest";
import { country, indicators, observations, places } from "./data";
import {
  changeClass,
  projectionsFor,
  PROJECTION_YEARS,
  signed,
  type Projections,
} from "./projections";

const at = async (slug: string) => {
  const place = (await places()).find(
    (p) => p.place_type === "district" && p.slug === slug,
  )!;
  return (await projectionsFor(place.place_id))!;
};

describe("population projections", () => {
  it("matches the report's figures for Nepal", async () => {
    const np = (await projectionsFor((await country())!.place_id))!;
    expect(np.first).toMatchObject({ year: 2026, people: 30_034_040 });
    expect(np.last).toMatchObject({ year: 2051, people: 33_536_988 });
    expect(np.scenarios).toEqual({
      low: 30_436_189,
      medium: 33_536_988,
      high: 34_485_224,
    });
    // The report prints 7.7% aged 65 and over in 2026.
    expect((100 * np.first.older) / np.first.people).toBeCloseTo(7.7, 1);
  });

  it("covers 85 places and no local government, with ages summing", async () => {
    const all = await places();
    const found = (
      await Promise.all(
        all.map(async (p) => [p.place_type, await projectionsFor(p.place_id)] as const),
      )
    ).filter((r): r is readonly [string, Projections] => r[1] !== null);
    const count = (type: string) => found.filter(([t]) => t === type).length;
    expect([count("country"), count("province"), count("district")]).toEqual([
      1, 7, 77,
    ]);
    expect(found).toHaveLength(85);
    for (const [type, p] of found) {
      expect(p.years.map((y) => y.year)).toEqual(PROJECTION_YEARS);
      expect(p.scenarios !== null).toBe(type === "country");
      for (const y of p.years)
        expect(Math.abs(y.under15 + y.working + y.older - y.people)).toBeLessThan(3);
    }
  });

  it("reads a growing and a shrinking district the right way round", async () => {
    expect((await at("kathmandu")).first.people).toBe(2_218_454);
    expect((await at("kathmandu")).last.people).toBe(2_711_328);
    expect((await at("khotang")).change).toBeLessThan(-40);
  });

  it("never reaches a generic accessor, which would take it for the population", async () => {
    expect(
      (await observations()).some((o) => o.indicator_id === "projected_population"),
    ).toBe(false);
    expect(
      (await indicators()).some((i) => i.indicator_id === "projected_population"),
    ).toBe(true);
  });

  it("classes and prints a change", () => {
    expect([-30, -20, -5, 0, 5, 20].map(changeClass)).toEqual([0, 1, 2, 2, 3, 4]);
    expect([12.44, -3, 0.01].map(signed)).toEqual(["+12.4%", "−3.0%", "0.0%"]);
  });
});
