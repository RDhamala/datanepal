import { expect, test } from "vitest";
import { monthlySeriesFor } from "./nrb-months";
import { leadWith, type Story } from "./place-stories";
import { readerData } from "./reader";

test("national figures join the map's topics instead of repeating them", async () => {
  const { series } = await readerData();
  expect([...new Set(series.map((s) => s.topic))].sort()).toEqual([
    "Agriculture",
    "Budget",
    "Economy",
    "Environment",
    "Health",
    "Infrastructure",
    "Labour",
  ]);
  expect(series.find((s) => s.id === "unemployment_rate")?.topic).toBe("Labour");
  expect(series.find((s) => s.id === "tax_revenue_pct_gdp")?.topic).toBe("Budget");
});

test("Nepal's inflation leads with the latest month, not the year's average", async () => {
  const [{ inflation }, monthly] = await Promise.all([
    readerData(),
    monthlySeriesFor("cpi_inflation_monthly"),
  ]);
  // The latest month the release holds, whichever it is: never a fixed one.
  expect(inflation.period).toBe(
    monthly!.latest.label.replace(/^m/, "M") + " · year on year",
  );
  expect(inflation.status).toBe(monthly!.latest.status);
  expect(inflation.text).toBe(monthly!.latest.value.toFixed(1) + "%");

  const year: Story = {
    id: "cpi_inflation_fiscal_year",
    title: "Inflation",
    topic: "Economy",
    note: "",
    period: "FY 2082/83 (2025/26)",
    status: "actual",
    source: "Nepal Rastra Bank",
    url: "",
    dataset: "nrb-cpi",
    text: "3.08%",
    points: [],
  };
  const led = leadWith(year, inflation);
  expect(led.text).toBe(inflation.text);
  expect(led.secondary).toBe("FY 2025/26 average 3.08%");
  expect(led.href).toBe("/indicators/cpi-inflation-monthly/");
  // The chart keeps drawing the fiscal years it was given.
  expect(led.id).toBe("cpi_inflation_fiscal_year");
});
