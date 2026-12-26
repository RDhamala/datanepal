import { schoolsFor } from "@/lib/schools";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["cehrd-flash"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await schoolsFor(place.place_id)) != null;
