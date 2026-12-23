import {
  HealthFacilitiesSection,
  PlaceHealth,
} from "@/components/health/HealthSection";
import { HealthIndicatorProfile } from "@/components/indicator/HealthIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  health_facilities: HealthIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "health",
    id: "facilities",
    label: "Facilities",
    order: 30,
    Section: HealthFacilitiesSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  { id: "health", label: "Health", order: 10, shows: onPlace, Section: PlaceHealth },
];
