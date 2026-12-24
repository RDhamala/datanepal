import { farmsFor } from "@/lib/farms";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["nso-nsca-2021-22"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await farmsFor(place.place_id)) != null;
