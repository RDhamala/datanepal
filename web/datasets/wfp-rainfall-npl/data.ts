import { rainfallFor } from "@/lib/data";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["wfp-rainfall-npl"];

export const onPlace: DatasetPlaceData["onPlace"] = // Down to districts: WFP publishes no rainfall for local governments.
  async (place) => (await rainfallFor(place.place_id)) != null;
