import { townsIn } from "@/lib/food-prices";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["wfp-food-prices"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await townsIn(place)).length > 0;
