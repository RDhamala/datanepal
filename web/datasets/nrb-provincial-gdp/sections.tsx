import { GdpSection } from "@/components/economy/GdpSection";
import { GdpIndicatorProfile } from "@/components/indicator/GdpIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  gdp_current_npr: GdpIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  { topic: "economy", id: "gdp", label: "GDP", order: 10, Section: GdpSection },
];
