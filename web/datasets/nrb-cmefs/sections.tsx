import { LatestMonthsSection } from "@/components/economy/MonthlySeries";
import { MonthlyIndicatorProfile } from "@/components/indicator/MonthlyIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  cpi_inflation_monthly: MonthlyIndicatorProfile,
  foreign_exchange_reserves_usd: MonthlyIndicatorProfile,
  foreign_exchange_reserves_import_months: MonthlyIndicatorProfile,
};

export const topicSections: DatasetSections["topicSections"] = [
  {
    topic: "economy",
    id: "latest",
    label: "Latest",
    order: 5,
    Section: LatestMonthsSection,
  },
];
