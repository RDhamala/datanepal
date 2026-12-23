import { expect, test } from "vitest";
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
