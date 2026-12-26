import { describe, expect, it } from "vitest";
import { breakdowns, censusShare, shareText } from "./breakdowns";
import {
  annualLine,
  lineDomain,
  formatTicks,
  niceAxis,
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
      "81.2%",
      "44.9%",
      "16.4%",
      "28.7%",
      "91.2%",
      "42.9%",
      "57.3%",
      "28.6%",
      "23.0%",
      "61.8%",
      "74.0%",
      "23.9%",
      "86.0%",
      "52.2%",
      "41.9%",
      "22.8%",
      "37.8%",
      "36.7%",
      "66.2%",
    ]);
    expect(shares[4]?.count).toBe(647744);
    expect(shares[8]?.total).toBe(20408124);
    // Every child aged 5 to 14, and nobody older.
    expect(shares[9]?.total).toBe(5_676_292);
    // NSO's own count of women-owned property: house, land or both.
    expect(shares[16]?.count).toBe(1_588_968);
    expect(shares[11]?.total).toBe(14_983_310);
    // Occupation counts the same workers as industry; marital status everyone
    // aged 10 and over; birth registration every child aged 0 to 5.
    expect(shares[13]?.total).toBe(14_983_310);
    expect(shares[14]?.total).toBe(23_958_868);
    expect(shares[15]?.total).toBe(3_007_648);
    expect(shares[20]?.total).toBe(6_666_937);
    expect(shares[21]?.total).toBe(6_660_841);
    expect(shares[22]?.total).toBe(2_190_592);
    expect(shares[23]?.total).toBe(2_190_592);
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

  it("labels value axes with round numbers, at most four lines", () => {
    // The Infrastructure hub's axis read 8.3%, 54.1%, 100% before this.
    const share = niceAxis(...lineDomain("electricity_access_pct", 18.6, 97.9, true));
    expect(share.ticks).toEqual([0, 50, 100]);
    expect([share.lo, share.hi]).toEqual([0, 100]);
    const cases: [number, number][] = [
      [0, 1712],
      [0, 156.2],
      [-3.4, 11.2],
      [99, 100],
      [8.3, 100],
      [1234.5, 1536.2],
      [0.02, 0.37],
    ];
    for (const [lo, hi] of cases) {
      const a = niceAxis(lo, hi);
      expect(a.ticks.length, `${lo}-${hi}`).toBeLessThanOrEqual(4);
      expect(a.ticks.length, `${lo}-${hi}`).toBeGreaterThanOrEqual(2);
      // Never clips the data, never crosses zero or 100 that the data did not.
      expect(a.lo).toBeLessThanOrEqual(lo);
      expect(a.hi).toBeGreaterThanOrEqual(hi);
      if (lo >= 0) expect(a.lo).toBeGreaterThanOrEqual(0);
      if (hi <= 100) expect(a.hi).toBeLessThanOrEqual(100);
      // Evenly spaced on a step of 1, 2, 2.5 or 5 times a power of ten.
      const step = a.ticks[1] - a.ticks[0];
      const mantissa = Number((step / 10 ** Math.floor(Math.log10(step))).toFixed(6));
      expect([1, 2, 2.5, 5], `${lo}-${hi} step ${step}`).toContain(mantissa);
      a.ticks.forEach((t, i) => expect(t).toBeCloseTo(a.ticks[0] + i * step, 9));
    }
    expect(niceAxis(-3.4, 11.2).ticks).toContain(0);
  });

  it("labels ticks exactly, without rounding neighbours together", () => {
    expect(formatTicks([0, 0.25, 0.5, 0.75])).toEqual(["0", "0.25", "0.50", "0.75"]);
    expect(formatTicks([0, 2500, 5000, 7500])).toEqual(["0", "2.5k", "5.0k", "7.5k"]);
    expect(formatTicks([0, 1000, 2000])).toEqual(["0", "1k", "2k"]);
    expect(formatTicks([-10, 0, 10, 20])).toEqual(["-10", "0", "10", "20"]);
    expect(formatTicks([0, 1e10, 2e10])).toEqual(["0", "10B", "20B"]);
    expect(formatTicks([-0.5, 0, 0.5])).toEqual(["-0.5", "0", "0.5"]);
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
