import { MovesIndicatorProfile } from "@/components/indicator/MovesIndicatorProfile";
import { MovesSection, PlaceMoves } from "@/components/migration/MovesSection";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  moved_within_nepal_rate: MovesIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "labour",
    id: "moves",
    label: "Moves within Nepal",
    order: 20,
    Section: MovesSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  { id: "moves", label: "Moves", order: 5, shows: onPlace, Section: PlaceMoves },
];
