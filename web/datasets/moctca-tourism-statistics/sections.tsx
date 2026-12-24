import { TourismSection } from "@/components/tourism/TourismSection";
import type { DatasetSections } from "@/lib/registry";

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "tourism",
    id: "visitors",
    label: "Visitors",
    order: 10,
    Section: TourismSection,
  },
];
