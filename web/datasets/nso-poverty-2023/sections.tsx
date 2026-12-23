import { PlacePoverty, PovertySection } from "@/components/economy/PovertySection";
import { PovertyIndicatorProfile } from "@/components/indicator/PovertyIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  poverty_rate: PovertyIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "economy",
    id: "poverty",
    label: "Poverty",
    order: 20,
    Section: PovertySection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  { id: "poverty", label: "Poverty", order: 30, shows: onPlace, Section: PlacePoverty },
];
