import { CustomsTradeSection } from "@/components/economy/CustomsTrade";
import type { DatasetSections } from "@/lib/registry";

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "economy",
    id: "partners",
    label: "Partners",
    order: 85,
    Section: CustomsTradeSection,
  },
];
