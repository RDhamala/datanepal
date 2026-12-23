import { describe, expect, it } from "vitest";
import { allPlaces, places } from "./data";
import { foodPrices, median, monthsBetween, townsIn } from "./food-prices";

/*
  Checked against WFP's own file, read on 23 December 2026, and against the
  survey's known size: 25 towns, 24 foods.
*/
describe("food prices", () => {
  const at = async (town: string, food: string, month: string) => {
    const all = await foodPrices();
    return all.towns.find((t) => t.name === town)!.prices[food][
      all.months.indexOf(month)
    ];
  };

  it("holds every town and food of the survey, each town once", async () => {
    const all = await foodPrices();
    expect(all.towns.length).toBe(25);
    expect(all.foods.length).toBe(24);
    expect(new Set(all.towns.map((t) => t.local.place_id)).size).toBe(25);
    expect(new Set(all.towns.map((t) => t.province.place_id)).size).toBe(7);
  });

  it("carries the prices WFP printed", async () => {
    expect(await at("Kathmandu", "rice_coarse", "2026-10")).toBe(80);
    expect(await at("Simikot", "rice_coarse", "2026-10")).toBe(95);
    // Probably a slip for 55, and published as printed.
    expect(await at("Bhairahawa", "cabbage", "2026-04")).toBe(555);
  });

  it("keeps a month nobody priced as a gap, not as a joined line", async () => {
    const all = await foodPrices();
    expect(all.months[0]).toBe("2019-04");
    const i = all.months.indexOf("2024-07");
    expect(all.towns.every((t) => t.prices.rice_coarse[i] === null)).toBe(true);
    expect(all.middle.rice_coarse[i]).toBeNull();
    expect(monthsBetween("2023-11", "2024-02")).toEqual([
      "2023-11",
      "2023-12",
      "2024-01",
      "2024-02",
    ]);
  });

  it("gives a place only the towns inside it", async () => {
    const count = async (...slugs: string[]) => {
      let parent: string | undefined;
      for (const slug of slugs) {
        const next = (await places()).find(
          (p) => p.slug === slug && (!parent || p.parent_place_id === parent),
        );
        parent = next!.place_id;
      }
      const place = (await places()).find((p) => p.place_id === parent)!;
      return (await townsIn(place)).map((t) => t.name);
    };
    expect(await count("karnali")).toHaveLength(6);
    expect(await count("bagmati", "chitawan")).toEqual(["Narayanghat"]);
    expect(await count("bagmati", "chitawan", "bharatpur")).toEqual(["Narayanghat"]);
    // Its neighbour has no market in the survey, and is given none.
    expect(await count("bagmati", "chitawan", "ratnanagar")).toEqual([]);
  });

  it("keeps market towns out of the default places", async () => {
    expect((await allPlaces()).filter((p) => p.place_type === "market")).toHaveLength(
      25,
    );
    expect((await places()).some((p) => p.place_type === "market")).toBe(false);
  });

  it("takes the middle of an even or odd number of towns", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 10])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});
