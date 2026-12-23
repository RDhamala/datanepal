import {
  DisasterSection,
  PlaceDisasters,
} from "@/components/environment/DisasterSection";
import { DisasterIndicatorProfile } from "@/components/indicator/DisasterIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  disaster_deaths: DisasterIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "environment",
    id: "disasters",
    label: "Disasters",
    order: 40,
    Section: DisasterSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  { id: "disasters", label: "Disasters", order: 40, Section: PlaceDisasters },
];
