import { SpendingIndicatorProfile } from "@/components/indicator/SpendingIndicatorProfile";
import type { DatasetSections } from "@/lib/registry";

export const indicatorPages: DatasetSections["indicatorPages"] = {
  local_government_expenditure: SpendingIndicatorProfile,
};
