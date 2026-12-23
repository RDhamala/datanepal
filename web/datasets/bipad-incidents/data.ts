import { disastersFor } from "@/lib/data";
import type { DatasetPlaceData } from "@/lib/registry";

export const datasets = ["bipad-incidents"];

export const onPlace: DatasetPlaceData["onPlace"] = // A local government with no record shows its district's.
  async (place, ancestors) => {
    for (const p of [place, ...ancestors])
      if (await disastersFor(p.place_id)) return true;
    return false;
  };
