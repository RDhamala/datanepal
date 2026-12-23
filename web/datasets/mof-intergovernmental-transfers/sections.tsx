import { BudgetIndicatorProfile } from "@/components/indicator/BudgetIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  federal_transfers_to_local_governments: BudgetIndicatorProfile,
};
