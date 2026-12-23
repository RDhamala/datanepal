import { projectionsFor } from "@/lib/projections";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["nso-projections-2021-2051"];

export const onPlace: DatasetPlaceData["onPlace"] = async (place) =>
  (await projectionsFor(place.place_id)) != null;
