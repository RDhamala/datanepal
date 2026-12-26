import { ProjectionIndicatorProfile } from "@/components/indicator/ProjectionIndicatorProfile";
import {
  PlaceProjections,
  ProjectionSection,
} from "@/components/projection/ProjectionSection";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  projected_population: ProjectionIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "population",
    id: "ahead",
    label: "To 2051",
    order: 10,
    Section: ProjectionSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  {
    id: "ahead",
    label: "To 2051",
    order: 2,
    shows: onPlace,
    Section: PlaceProjections,
  },
];
