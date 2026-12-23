import { LocalProjections } from "@/components/projection/ProjectionSection";
import { localOutlookFor } from "@/lib/local-projections";
import type { DatasetSections } from "@/lib/registry";

export const placeSections: DatasetSections["placeSections"] = [
  {
    id: "to-2036",
    label: "To 2036",
    order: 2,
    shows: async (place) => (await localOutlookFor(place.place_id)) != null,
    Section: LocalProjections,
  },
];
