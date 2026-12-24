import { describe, expect, it } from "vitest";
import { observations } from "./data";
import { fiscalMonthNumber, formatPeriod, monthEndLabel } from "./format";
import { monthlySeriesFor, yearToDateFor } from "./nrb-months";

/*
  NRB's latest months (ADR-0023). Asserted against what the bank printed in
  its December 2026 tables, not only against the export agreeing with itself.
*/

describe("Nepali months (ADR-0023)", () => {
  it("names a Nepali month by the month it ends in, as NRB does", () => {
    // Kartik 2083 runs 2026-10-17 to 2026-11-16: "mid-November", not October.
    const kartik = {
      period_type: "month",
      period_start: "2026-10-17",
      period_end: "2026-11-16",
    };
    expect(formatPeriod(kartik)).toBe("mid-Nov 2026");
    expect(monthEndLabel("2026-11-16", "long")).toBe("mid-November 2026");
    expect(fiscalMonthNumber("2026-11-16")).toBe(4);
    expect(fiscalMonthNumber("2026-08-16")).toBe(1);
    expect(fiscalMonthNumber("2027-07-16")).toBe(12);
    // A Gregorian month, as food prices use, keeps its own name.
    const october = {
      period_type: "month",
      period_start: "2026-10-01",
      period_end: "2026-10-31",
    };
    expect(formatPeriod(october)).toBe("October 2026");
    expect(
      formatPeriod({
        period_type: "fiscal_year_to_date",
        period_start: "2026-07-17",
        period_end: "2026-11-16",
      }),
    ).toBe("FY 2083/84 to mid-November");
  });

  it("keeps NRB's months and year so far off every generic accessor", async () => {
    const shown = await observations();
    expect(
      shown.some(
        (o) => o.dataset_id === "nrb-cmefs" && o.period_type !== "fiscal_year",
      ),
    ).toBe(false);
  });

  it("draws reserves by month, with the month NRB misprinted left as a gap", async () => {
    const s = (await monthlySeriesFor("foreign_exchange_reserves_usd"))!;
    expect(s.latest.periodEnd >= "2026-10-17").toBe(true);
    // Ashadh 2079/80, as NRB printed it: US$11,708.8 million.
    const ashadh = s.months.find((m) => m.periodEnd === "2023-07-16");
    expect(ashadh?.value).toBeCloseTo(11_708_849_232, -6);
    // NRB's December 2026 tables repeat other months' figures for
    // mid-October 2025; the connector drops it, and nothing stands in.
    expect(s.months.some((m) => m.periodEnd.startsWith("2025-10"))).toBe(false);
    expect(s.months.some((m) => m.periodEnd.startsWith("2025-09"))).toBe(true);
    expect(s.months.some((m) => m.periodEnd.startsWith("2025-11"))).toBe(true);
  });

  it("splits monthly inflation into food and non-food beside the overall rate", async () => {
    const s = (await monthlySeriesFor("cpi_inflation_monthly"))!;
    expect(s.parts.map((p) => p.memberId).sort()).toEqual([
      "food_beverages",
      "non_food_services",
    ]);
    const food = s.parts.find((p) => p.memberId === "food_beverages")!;
    // Poush 2079/80, NRB's "January" 2023: food prices up 4.8% on a year earlier.
    expect(food.months.find((m) => m.periodEnd === "2023-01-14")?.value).toBeCloseTo(
      4.82,
      1,
    );
  });

  it("sets the year so far beside the same months a year earlier, never a whole year", async () => {
    const y = (await yearToDateFor("workers_remittances_npr"))!;
    expect(y.fiscalYear).toBe("FY 2083/84");
    expect(y.months).toBeGreaterThanOrEqual(3);
    expect(y.months).toBeLessThan(12);
    expect(y.previous?.fiscalYear).toBe("FY 2082/83");
    expect(y.status).toBe("provisional");
    // Trade can trail the other series by a month, never lead them.
    const exports = (await yearToDateFor("merchandise_exports_npr"))!;
    expect(exports.months <= y.months && exports.months >= y.months - 1).toBe(true);
  });
});
