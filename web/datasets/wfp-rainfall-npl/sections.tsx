import {
  PlaceRainfall,
  RainfallSection,
} from "@/components/environment/RainfallSection";
import { RainfallIndicatorProfile } from "@/components/indicator/RainfallIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  rainfall_annual: RainfallIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "environment",
    id: "rainfall",
    label: "Rainfall",
    order: 60,
    Section: RainfallSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  {
    id: "rainfall",
    label: "Rainfall",
    order: 80,
    shows: onPlace,
    Section: PlaceRainfall,
  },
];
