import type { Observation } from "./data";

type Breakdown = {
  dimension: string;
  member: string;
  label: string;
  base: string;
  title: string;
  intro: string;
};

// Only mutually exclusive census categories. Each map names the numerator.
// The education table has its own population, distinct from the literacy table.
export const breakdowns: Partial<Record<string, Breakdown>> = {
  households_by_drinking_water: {
    dimension: "drinking_water_source",
    member: "tap_piped_in_premises",
    label: "Piped water on the premises",
    base: "private households",
    title: "Where households get drinking water",
    intro: "The main drinking water source reported by each private household.",
  },
  households_by_cooking_fuel: {
    dimension: "cooking_fuel",
    member: "firewood",
    label: "Cooking with firewood",
    base: "private households",
    title: "Fuels used for cooking",
    intro: "The fuel each private household usually uses for cooking.",
  },
  households_by_lighting: {
    dimension: "lighting_source",
    member: "electricity",
    label: "Electric lighting",
    base: "private households",
    title: "Main source of lighting",
    intro: "The main source of light in each private household.",
  },
  households_by_toilet: {
    dimension: "toilet_type",
    member: "flush_septic_tank",
    label: "Flush toilet with septic tank",
    base: "private households",
    title: "Toilet facilities",
    intro: "The type of toilet facility each private household uses.",
  },
  population_by_disability: {
    dimension: "disability",
    member: "reported",
    label: "Reported disability",
    base: "people",
    title: "Disability reported in the census",
    intro:
      "People reporting multiple disabilities count once. Unstated responses are shown separately.",
  },
  population_by_education_level: {
    dimension: "education_level",
    member: "primary",
    label: "Primary as highest level",
    base: "people in the education table",
    title: "Highest level completed",
    intro:
      "These percentages use the census education table, which covers a different group from the literacy figures.",
  },
  population_by_economic_activity: {
    dimension: "economic_activity",
    member: "employed",
    label: "Usually active and employed",
    base: "people aged 10 and over",
    title: "Usual economic activity",
    intro:
      "The census groups people aged 10 and over by their usual activity. This share uses the whole age group, including people outside the labour force.",
  },
};

export function shareText(n: number) {
  if (n > 0 && n < 0.05) return "<0.1%";
  if (n < 100 && n > 99.95) return ">99.9%";
  return n.toFixed(1) + "%";
}

// Take components and denominator from the same census, place and sex.
// Missing cells must never become zero. Avoid adding the sex subtotals twice.
export function censusShare(
  id: string,
  rows: Pick<
    Observation,
    "dimension_key" | "value_numeric" | "period_start" | "status" | "dataset_id"
  >[],
  year: number,
  sex: "all" | "female" | "male" = "all",
) {
  const spec = breakdowns[id];
  if (!spec) return null;
  const cells = new Map<string, number>();
  let dataset: string | undefined;
  for (const row of rows) {
    if (row.status !== "actual" || Number(row.period_start.slice(0, 4)) !== year)
      continue;
    const dims = new Map(
      row.dimension_key.split("|").map((d) => {
        const [key, value] = d.split("=");
        return [key, value] as const;
      }),
    );
    const key = dims.get(spec.dimension);
    if (!key || (dims.get("sex") ?? "all") !== sex) continue;
    if (dataset && row.dataset_id !== dataset) return null;
    dataset = row.dataset_id;
    if (cells.has(key) || row.value_numeric === null || row.value_numeric < 0)
      return null;
    cells.set(key, row.value_numeric);
  }
  const total = cells.get("all");
  if (!total) return null;
  cells.delete("all");
  if ([...cells.values()].reduce((a, b) => a + b, 0) !== total) return null;
  let count = cells.get(spec.member);
  if (spec.dimension === "disability") {
    const none = cells.get("none"),
      unknown = cells.get("not_stated");
    if (none === undefined || unknown === undefined) return null;
    count = total - none - unknown;
  }
  if (count === undefined) return null;
  const share = (100 * count) / total;
  return { ...spec, total, count, share, text: shareText(share) };
}
