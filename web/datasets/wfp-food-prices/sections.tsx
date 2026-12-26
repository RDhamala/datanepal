import {
  FoodPriceSection,
  PlaceFoodPrices,
} from "@/components/economy/FoodPriceSection";
import { FoodPriceIndicatorProfile } from "@/components/indicator/FoodPriceIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";
import { onPlace } from "./data";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  retail_food_price: FoodPriceIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "economy",
    id: "prices",
    label: "Food prices",
    order: 50,
    Section: FoodPriceSection,
  },
];

export const placeSections: DatasetSections["placeSections"] = [
  {
    id: "prices",
    label: "Food prices",
    order: 50,
    shows: onPlace,
    Section: PlaceFoodPrices,
  },
];
