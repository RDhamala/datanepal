import { povertyFor } from "@/lib/data";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["nso-poverty-2023"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await povertyFor(place.place_id)) != null;
