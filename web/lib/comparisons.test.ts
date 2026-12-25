import { describe, expect, it } from "vitest";
import places from "../generated/home.json";
import locals from "../generated/home-local.json";
import { comparisons, difference } from "./comparisons";

describe("shared comparisons", () => {
  it("matches historical rates to the same place and period", () => {
    const kt = places.find((p) => p.path === "bagmati/kathmandu")!;
    const lp = places.find((p) => p.path === "bagmati/lalitpur")!;
    const measures = comparisons([kt, lp]);
    const lit = measures.find((m) => m.id === "literacy_rate")!;
    expect(lit.periods.map((p) => p.year)).toEqual([2011, 2021]);
    expect(lit.periods[1].cells[0].text).toBe("89.2%");
    expect(new Set(measures.map((m) => m.id)).size).toBe(measures.length);
    expect(measures.some((m) => m.id === "literacy_female")).toBe(true);
  });

  it("omits mixed population bases and excludes years missing in one place", () => {
    const a = places.find((p) => p.path === "bagmati/kathmandu")!;
    const b = locals.find((p) => p.path === "karnali/humla/simkot")!;
    const measures = comparisons([a, { ...b, prior: [], finance: [] }]);
    expect(measures.some((m) => m.id === "population")).toBe(false);
    expect(measures.every((m) => m.periods.length === 1)).toBe(true);
    expect(measures.some((m) => m.story.topic === "Budget")).toBe(false);
  });

  it("distinguishes rate gaps from relative differences and handles zero", () => {
    expect(difference(75, 60, true, false)).toBe("+15 percentage points (+25%)");
    expect(difference(40, 50, false, false)).toBe("−10 (−20%)");
    expect(difference(40, 0, false, false)).toContain("undefined");
    expect(difference(0, 5, false, false)).toBe("−5 (−100%)");
  });
});
