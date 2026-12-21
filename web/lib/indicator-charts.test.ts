import { describe, expect, it } from "vitest";
import { breakdowns, censusShare, shareText } from "./breakdowns";
import {
  annualLine,
  lineDomain,
  breaksIn,
  niceTicks,
  yearLabels,
  rangeStarts,
} from "./chart-scale";
import { baseline } from "./findings";
import { country, numericAt, observations } from "./data";

describe("indicator breakdowns", () => {
  it("computes the census shares with each table's own denominator", async () => {
    const np = await country();
    const obs = await observations();
    const shares = Object.keys(breakdowns).map((id) =>
      censusShare(id, numericAt(obs, np!.place_id, id), 2021),
    );
    expect(shares.map((s) => s?.text)).toEqual([
      "34.6%",
      "51.0%",
      "92.2%",
      "55.1%",
      "2.2%",
      "28.7%",
      "42.9%",
      "86.0%",
      "52.2%",
      "41.9%",
      "22.8%",
      "37.8%",
      "36.7%",
      "66.2%",
    ]);
    expect(shares[4]?.count).toBe(647744);
    expect(shares[5]?.total).toBe(20408124);
    expect(shares[10]?.total).toBe(6_666_937);
    expect(shares[11]?.total).toBe(6_660_841);
    expect(shares[12]?.total).toBe(2_190_592);
    expect(shares[13]?.total).toBe(2_190_592);
  });
  const cell = (member: string, value: number | null, sex = "all") => ({
    dimension_key: "disability=" + member + "|sex=" + sex,
    value_numeric: value,
    status: "actual",
    period_start: "2021-11-25",
    dataset_id: "census",
  });
  const rows = [
    cell("all", 100),
    cell("none", 80),
    cell("not_stated", 4),
    cell("physical", 16),
  ];
  const id = "population_by_disability";
  it("excludes unspecified responses and ignores other sex subtotals", () => {
    expect(censusShare(id, [...rows, cell("none", 20, "female")], 2021)?.share).toBe(
      16,
    );
    expect(censusShare(id, rows, 2021, "male")).toBeNull();
  });
  it("does not convert missing, mixed or duplicated cells to valid shares", () => {
    expect(censusShare(id, rows.slice(0, 3), 2021)).toBeNull();
    expect(censusShare(id, [...rows, rows[2]], 2021)).toBeNull();
    expect(
      censusShare(id, [...rows.slice(0, 3), cell("physical", null)], 2021),
    ).toBeNull();
    expect(
      censusShare(id, [...rows.slice(0, 3), { ...rows[3], dataset_id: "other" }], 2021),
    ).toBeNull();
    expect(censusShare(id, rows, 2022)).toBeNull();
  });
  it("distinguishes a tiny positive value from zero", () => {
    expect(shareText(0.001)).toBe("<0.1%");
    expect(shareText(0)).toBe("0.0%");
  });
});
describe("annual charts", () => {
  it("keeps share axes in range without clipping other measures", () => {
    for (const id of ["electricity_access_pct", "immunization_dpt_rate"]) {
      expect(lineDomain(id, 8, 97.9, true)).toEqual([0, 100]);
      expect(lineDomain(id, 100, 100, true)).toEqual([99, 100]);
      expect(lineDomain(id, 0, 103, true)[1]).toBeGreaterThanOrEqual(103);
    }
    const mobile = lineDomain("mobile_subscriptions_per100", 0, 139.5, true);
    const debt = lineDomain("government_debt_pct_gdp", 10, 96, true);
    expect(mobile[1]).toBeGreaterThan(139.5);
    expect(debt[1]).toBeGreaterThan(100);
    expect(lineDomain("cpi_inflation_annual", -3, 5, true)[0]).toBeLessThan(0);
  });

  it("keeps the starting value and year for large relative changes", () => {
    const last = { year: 2025, value: 120 };
    expect(baseline({ year: 2005, value: 1 }, last)).toBe("1 in 2005");
    expect(baseline({ year: 2005, value: 0 }, last)).toBe("0 in 2005");
    expect(baseline({ year: 2005, value: 110 }, last)).toBeNull();
  });

  it("leaves gaps in both the web and exported lines", () => {
    expect(
      annualLine(
        [2007, 2008, 2010, 2019, 2020],
        (v) => v,
        (v) => v,
        () => 4,
      ),
    ).toBe("M2007,4L2008,4M2010,4M2019,4L2020,4");
  });
  it("keeps the end years and adds milestones as space allows", () => {
    const mobile = yearLabels(1960, 2025, 260);
    expect(mobile[0]).toBe(1960);
    expect(mobile.at(-1)).toBe(2025);
    expect(mobile.length).toBeGreaterThan(2);
    expect(yearLabels(1960, 2025, 1024).length).toBeGreaterThan(mobile.length);
  });
});

it("offers distinct trend windows starting at real observations", () => {
  const starts = (...years: number[]) => rangeStarts(years.map((year) => ({ year })));
  expect(starts(1990, 2001, 2004, 2019, 2020, 2021)).toEqual([1990, 2001, 2019]);
  expect(starts(1970, 2025)).toEqual([1970]);
  expect(starts(1995, 2024, 2025)).toEqual([1995, 2024]);
  expect(starts(2020, 2021)).toEqual([2020]);
});

describe("niceTicks", () => {
  it("labels the axis with round numbers and never clips the data", () => {
    // GDP per capita, 1960-2025: zero to 1,536 padded to about 1,690.
    expect(niceTicks(0, 1690).ticks).toEqual([0, 500, 1000, 1500, 2000]);
    // Remittances, share of GDP: 16.2-32.3% padded.
    const r = niceTicks(14.6, 33.9);
    expect(r.lo).toBeLessThanOrEqual(14.6);
    expect(r.hi).toBeGreaterThanOrEqual(33.9);
    expect(r.ticks).toEqual([10, 20, 30, 40]);
    // A share is never pushed past 100.
    expect(niceTicks(40, 98).ticks).toEqual([40, 60, 80, 100]);
    // Inflation crossing zero keeps its negative range.
    expect(niceTicks(-2.1, 11.3).ticks).toEqual([-5, 0, 5, 10, 15]);
    // A flat series still gets an axis.
    expect(niceTicks(5, 5).ticks).toEqual([5]);
    // Never more than four gaps, whatever the range.
    for (const [a, b] of [
      [0, 7],
      [3.3, 9.9],
      [0, 29_164_578],
      [-0.4, 0.4],
    ])
      expect(niceTicks(a, b).ticks.length).toBeLessThanOrEqual(5);
  });
});

describe("series breaks", () => {
  it("are marked only when the plotted range spans them", () => {
    expect(breaksIn("remittances_percent_gdp", 1993, 2025).map((b) => b.year)).toEqual([
      2002,
    ]);
    // A 10-year view starts after the 2002 break, so it draws none.
    expect(breaksIn("remittances_percent_gdp", 2015, 2025)).toEqual([]);
    expect(breaksIn("mobile_subscriptions_per100", 2015, 2025)).toHaveLength(1);
    expect(breaksIn("gdp_per_capita_usd", 1960, 2025)).toEqual([]);
  });

  it("sit where the published series actually jumps", async () => {
    const np = await country();
    const obs = await observations();
    for (const [id, year] of [
      ["remittances_percent_gdp", 2002],
      ["mobile_subscriptions_per100", 2024],
    ] as const) {
      const at = (y: number) =>
        numericAt(obs, np!.place_id, id).find(
          (o) => new Date(o.period_start).getUTCFullYear() === y,
        )?.value_numeric;
      const before = at(year - 1);
      const after = at(year);
      expect(before, id).toBeTypeOf("number");
      expect(Math.abs(after! / before! - 1), id).toBeGreaterThan(0.15);
    }
  });
});
