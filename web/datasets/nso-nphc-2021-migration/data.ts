import { movesFor } from "@/lib/moves";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["nso-nphc-2021"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await movesFor(place.place_id)) != null;
