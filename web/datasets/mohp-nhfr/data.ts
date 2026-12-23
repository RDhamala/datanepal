import { healthFor } from "@/lib/data";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["mohp-nhfr"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await healthFor(place.place_id)) != null;
