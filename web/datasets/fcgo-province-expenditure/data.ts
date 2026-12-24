import { provinceSpendingFor } from "@/lib/province-spending";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["fcgo-province-expenditure"];

/** Provinces only: Nepal's figure is the provinces together, drawn on the topic. */
export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  place.place_type === "province" &&
  (await provinceSpendingFor(place.place_id)) != null;
