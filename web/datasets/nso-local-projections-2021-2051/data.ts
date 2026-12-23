import { localOutlookFor } from "@/lib/local-projections";
import { childrenOf } from "@/lib/data";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["nso-local-projections-2021-2051"];

/** A local government's own page, and its district's, which lists it. */
export const onPlace: DatasetPlaceData["onPlace"] = async (place) => {
  if (place.place_type !== "district")
    return (await localOutlookFor(place.place_id)) != null;
  const within = await childrenOf(place.place_id);
  return (await Promise.all(within.map((p) => localOutlookFor(p.place_id)))).some(
    Boolean,
  );
};
