import type { Observation } from "./data";

type Breakdown = {
  heading?: string;
  dimension: string;
  member: string;
  label: string;
  base: string;
  title: string;
  intro: string;
  /** What the intro leaves out, for "Sources and methodology". */
  detail?: string;
  /** Set where no category stands for the topic: readers choose one instead. */
  pick?: {
    group: string;
    label: string;
    /** A remainder whose contents vary by place, so never offered. */
    residual?: string;
    /** What an absent group means where the source leaves it out, such as
     *  "fewer than 10". Without this, an absent group stops the build. */
    absent?: string;
  };
};

// Each map names the numerator. Facilities allow multiple responses.
// The education table has its own population, distinct from the literacy table.
export const breakdowns: Partial<Record<string, Breakdown>> = {
  households_by_drinking_water: {
    dimension: "drinking_water_source",
    member: "tap_piped_in_premises",
    label: "Piped water on the premises",
    base: "private households",
    title: "Where households get drinking water",
    intro: "Each household’s main water source.",
  },
  households_by_cooking_fuel: {
    dimension: "cooking_fuel",
    member: "firewood",
    label: "Cooking with firewood",
    base: "private households",
    title: "Fuels used for cooking",
    intro: "The fuel each household usually cooks with.",
  },
  households_by_lighting: {
    dimension: "lighting_source",
    member: "electricity",
    label: "Electric lighting",
    base: "private households",
    title: "Main source of lighting",
    intro: "Each household’s main source of light.",
  },
  households_by_toilet: {
    dimension: "toilet_type",
    member: "flush_septic_tank",
    label: "Flush toilet with septic tank",
    base: "private households",
    title: "Toilet facilities",
    intro: "The type of toilet each household uses.",
  },
  population_by_disability: {
    dimension: "disability",
    member: "reported",
    label: "Reported disability",
    base: "people",
    title: "Disability reported in the census",
    intro: "People with several disabilities count once.",
    detail: "Unstated responses are shown separately.",
  },
  population_by_religion: {
    heading: "Religion",
    dimension: "religion",
    member: "hindu",
    label: "Residents recorded as Hindu",
    base: "residents",
    title: "Population by religion",
    intro: "Residents by religion.",
    pick: { group: "religion", label: "Residents recorded as" },
  },
  population_by_mother_tongue: {
    heading: "Mother tongue",
    dimension: "mother_tongue",
    member: "nepali",
    label: "Nepali speakers",
    base: "residents",
    title: "Population by mother tongue",
    intro: "Residents by first language.",
    detail:
      "Languages with fewer than ten speakers in a place are counted under Others. Categories and spellings are the census’s own.",
    pick: {
      group: "language",
      label: "Residents whose mother tongue is",
      residual: "other",
      absent: "fewer than 10",
    },
  },
  population_by_caste_ethnicity: {
    heading: "Caste and ethnicity",
    dimension: "caste_ethnicity",
    member: "kshetri",
    label: "Residents recorded as Kshetri",
    base: "residents",
    title: "Population by caste and ethnicity",
    intro: "Residents by caste or ethnic group.",
    detail:
      "Groups with fewer than ten people in a place are counted under Others. Categories and spellings are the census’s own.",
    pick: {
      group: "group",
      label: "Residents recorded as",
      residual: "other",
      absent: "fewer than 10",
    },
  },
  population_by_education_level: {
    dimension: "education_level",
    member: "primary",
    label: "Primary as highest level",
    base: "people in the education table",
    title: "Highest level completed",
    intro: "The highest level people have completed.",
    detail:
      "Shares use the total in Table 18 of the NSO census results portal. Grade labels follow Table 25 of the national census report. Literacy uses everyone aged five and over.",
  },
  population_by_school_attendance: {
    heading: "School attendance",
    dimension: "school_attendance",
    member: "attending",
    label: "Attending school",
    base: "children aged 5 to 14",
    title: "Children in and out of school",
    intro: "Children aged 5 to 14, in school or not.",
    detail:
      "Attending includes early childhood classes. Older ages are left out because, from 15, the census table does not count anyone who has passed the SLC/SEE.",
  },
  population_by_economic_activity: {
    dimension: "economic_activity",
    member: "employed",
    label: "Usually active and employed",
    base: "people aged 10 and over",
    title: "Usual economic activity",
    intro: "Whether people aged 10+ usually work.",
    detail: "People outside the labour force are included.",
  },
  population_by_industry: {
    heading: "Work by industry",
    dimension: "industry",
    member: "agriculture",
    label: "Working in farming, forestry or fishing",
    base: "people who worked",
    title: "Industries people work in",
    intro: "People aged 10+ who worked in the past year.",
    detail:
      "Any work in the 12 months before the census counts, including seasonal work.",
  },
  population_by_employment_status: {
    heading: "Employees and own-account workers",
    dimension: "employment_status",
    member: "employee",
    label: "Working as an employee",
    base: "people who worked",
    title: "Employees, employers and own-account workers",
    intro: "People aged 10+ who worked in the past year.",
    detail:
      "Any work in the 12 months before the census counts, including seasonal work.",
  },
  population_by_occupation: {
    heading: "Work by occupation",
    dimension: "occupation",
    member: "elementary",
    label: "In elementary occupations, such as labouring",
    base: "people who worked",
    title: "Occupations people work in",
    intro: "People aged 10+ who worked in the past year.",
    detail:
      "Any work in the 12 months before the census counts, including seasonal work. Occupations are the ten major groups of the international classification (ISCO).",
  },
  population_by_marital_status: {
    heading: "Marital status",
    dimension: "marital_status",
    member: "married",
    label: "Married",
    base: "people aged 10 and over",
    title: "Marital status",
    intro: "Whether people aged 10+ are married.",
    detail: "Married includes people living together as married.",
  },
  population_by_birth_registration: {
    heading: "Birth registration",
    dimension: "birth_registration",
    member: "registered",
    label: "Birth registered",
    base: "children aged 0 to 5",
    title: "Children whose birth is registered",
    intro: "Children aged 0 to 5, registered or not.",
    detail:
      "As the household reported it. Children living in institutions count only at district level.",
  },
  households_by_female_property: {
    heading: "Women’s property ownership",
    dimension: "female_property",
    member: "owned",
    label: "Households where a woman owns the house or land",
    base: "private households",
    title: "Whether a woman owns the house or land",
    intro: "If any woman owns the house or land.",
  },
  households_by_house_ownership: {
    heading: "Home ownership",
    dimension: "house_ownership",
    member: "owned",
    label: "Living in an owned home",
    base: "private households",
    title: "Owned, rented and other homes",
    intro: "How households occupy their homes.",
  },
  households_by_wall_material: {
    heading: "Outer wall materials",
    dimension: "outer_wall_material",
    member: "cement_bonded_brick_stone",
    label: "Brick or stone walls with cement",
    base: "private households",
    title: "Materials by household",
    intro: "What each home’s outer walls are made of.",
  },
  households_by_roof_material: {
    heading: "Roof materials",
    dimension: "roof_material",
    member: "galvanized_sheet",
    label: "Galvanized sheet roofs",
    base: "private households",
    title: "Materials by household",
    intro: "The main material of each home’s roof.",
  },
  households_by_size: {
    heading: "Household size",
    dimension: "household_size",
    member: "4",
    label: "Four-person households",
    base: "households",
    title: "Households by number of members",
    intro: "How many people live in each household.",
    detail:
      "Local figures leave out institutions. Higher levels count each institution as one household.",
  },
  households_by_facility: {
    heading: "Household amenities",
    dimension: "household_facility",
    member: "internet",
    label: "Internet at home",
    base: "private households",
    title: "Household amenities and assets",
    intro: "One household can own several items.",
    detail: "Shares can add up to more than 100%.",
  },
  absent_population_by_country: {
    heading: "Household members abroad by destination",
    dimension: "absence_country",
    member: "middle_east",
    label: "Living in the Middle East",
    base: "household members abroad",
    title: "Where household members lived abroad",
    intro: "Where people abroad lived on census day.",
  },
  absent_population_by_reason: {
    heading: "Reasons for living abroad",
    dimension: "absence_reason",
    member: "salary_wage_job",
    label: "Abroad for paid work",
    base: "household members abroad",
    title: "Why household members went abroad",
    intro: "The main reason their households gave.",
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
  member?: string,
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
  if (spec.dimension === "household_facility") {
    const none = cells.get("none"),
      any = cells.get("at_least_one");
    if (none === undefined || any === undefined || none + any !== total) return null;
    cells.delete("none");
    if ([...cells.values()].some((v) => v > any)) return null;
  } else if ([...cells.values()].reduce((a, b) => a + b, 0) !== total) return null;
  let count = member === "all" ? total : cells.get(member ?? spec.member);
  // Both ask what was reported at all: everyone less "none" and "not stated".
  if (
    member === undefined &&
    (spec.dimension === "disability" || spec.dimension === "female_property")
  ) {
    const none = cells.get("none"),
      unknown = cells.get("not_stated");
    if (none === undefined || unknown === undefined) return null;
    count = total - none - unknown;
  }
  if (count === undefined) return null;
  const share = (100 * count) / total;
  return { ...spec, total, count, share, text: shareText(share) };
}
