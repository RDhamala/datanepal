import { expect, it } from "vitest";
import { abroadBySex } from "./census";
import { numericAt, observations, onSpine, places } from "./data";

it("reconciles reported household members abroad at every geographic level", async () => {
  const obs = await observations();
  const spine = (await places()).filter(onSpine);
  expect(spine).toHaveLength(838);
  for (const place of spine) {
    const rows = numericAt(obs, place.place_id, "absent_population_abroad");
    const total = rows.find(
      (r) => r.dimension_key === "sex=all" && r.period_start.startsWith("2021"),
    )?.value_numeric;
    expect(abroadBySex(rows, "2021", total ?? 0), place.name_en).toHaveLength(2);
  }
});
it("rejects missing values and incompatible totals", () => {
  const data = ["all", "female", "male"].map((sex, i) => ({
    dimension_key: "sex=" + sex,
    period_start: "2021-11-25",
    status: "actual",
    dataset_id: "census",
    value_numeric: [75, 25, 50][i],
  }));
  expect(abroadBySex(data, "2021", 75)?.map((row) => row.value)).toEqual([25, 50]);
  expect(abroadBySex(data.slice(0, 2), "2021", 75)).toBeNull();
  expect(abroadBySex(data, "2021", 76)).toBeNull();
  expect(abroadBySex(data, "2023", 75)).toBeNull();
});
