import { TradeSection } from "@/components/economy/Trade";
import type { DatasetSections } from "@/lib/registry";

export const topicSections: DatasetSections["topicSections"] = [
  { topic: "economy", id: "trade", label: "Trade", order: 80, Section: TradeSection },
];
