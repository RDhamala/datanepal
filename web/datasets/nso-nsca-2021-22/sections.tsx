import { FarmTopicSection, PlaceFarms } from "@/components/agriculture/FarmSection";
import { FarmIndicatorProfile } from "@/components/indicator/FarmIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  agricultural_holdings: FarmIndicatorProfile,
  agricultural_holding_area: FarmIndicatorProfile,
  agricultural_parcels: FarmIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "agriculture",
    id: "farming",
    label: "Farm land",
    order: 10,
    Section: FarmTopicSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  { id: "farming", label: "Farming", order: 35, shows: onPlace, Section: PlaceFarms },
];
