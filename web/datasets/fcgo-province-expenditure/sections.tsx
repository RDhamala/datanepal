import {
  PlaceProvinceSpending,
  ProvinceSpendingSection,
} from "@/components/budget/ProvinceSpending";
import { ProvinceSpendingIndicatorProfile } from "@/components/indicator/ProvinceSpendingIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  province_government_expenditure: ProvinceSpendingIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "government",
    id: "province-spending",
    label: "Province spending",
    order: 20,
    Section: ProvinceSpendingSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  {
    id: "province-spending",
    label: "Province spending",
    order: 75,
    shows: onPlace,
    Section: PlaceProvinceSpending,
  },
];
