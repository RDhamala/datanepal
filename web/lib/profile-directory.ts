import { rupees } from "./budget";
import { formatNumber, formatPeriod } from "./format";
import { rate, type Measure, type ProfileRow } from "./profile-measures";

export type Breakdown = {
  id: string;
  start: string;
  status: string;
  unit: string;
  source: { dataset: string; publisher: string; url: string; licence: string };
  rows: {
    member: string;
    label: string;
    all: number;
    female?: number;
    male?: number;
  }[];
};

export const labels: Record<Measure, [string, string, string]> = {
  literacy: ["Literacy rate", "Age 5+", "people aged 5 and over could read and write"],
  female: [
    "Female literacy",
    "Age 5+",
    "women and girls aged 5 and over could read and write",
  ],
  male: [
    "Male literacy",
    "Age 5+",
    "men and boys aged 5 and over could read and write",
  ],
  work: [
    "Employed",
    "Age 10+",
    "people aged 10 and over were usually economically active and employed",
  ],
  farm: [
    "Farming work",
    "Of people who worked",
    "people aged 10 and over who worked in the year before the census did so in farming, forestry or fishing",
  ],
  abroad: [
    "Paid work abroad",
    "Of members abroad",
    "household members abroad left for a salary or wage",
  ],
  disability: [
    "Reported disability",
    "All residents",
    "residents reported a disability",
  ],
  internet: [
    "Internet at home",
    "Private households",
    "private households reported internet access",
  ],
  water: [
    "Piped water on site",
    "Private households",
    "private households used piped water on the premises as their main drinking water source",
  ],
  lighting: [
    "Electric lighting",
    "Private households",
    "private households mainly used electricity for lighting",
  ],
  toilet: [
    "Toilet access",
    "Private households",
    "private households had access to a toilet, including public toilets",
  ],
  wood: [
    "Firewood for cooking",
    "Private households",
    "private households mainly cooked with firewood",
  ],
  property: [
    "Women own property",
    "Private households",
    "private households had a woman who owned the house or land",
  ],
};

export const sections = {
  Population: "population",
  Education: "education",
  Households: "households",
  Employment: "work",
  Migration: "abroad",
  Budget: "budget",
};
export type Topic = keyof typeof sections;
export type Indicator = {
  topic: Topic;
  id: string;
  title: string;
  subtitle: string;
  measure?: Measure;
  member?: string;
};

export const directory: Indicator[] = [
  {
    topic: "Population",
    id: "population",
    title: "Population by age and sex",
    subtitle: "Residents",
  },
  {
    topic: "Population",
    id: "population_by_religion",
    title: "Religion",
    subtitle: "Residents",
  },
  {
    topic: "Population",
    id: "population_by_mother_tongue",
    title: "Mother tongue",
    subtitle: "Residents",
  },
  {
    topic: "Population",
    id: "population_by_caste_ethnicity",
    title: "Caste and ethnicity",
    subtitle: "Residents",
  },
  {
    topic: "Population",
    id: "population_by_disability",
    title: "Disability by type",
    subtitle: "Reported a disability",
    measure: "disability",
  },
  {
    topic: "Population",
    id: "population_by_marital_status",
    title: "Marital status",
    subtitle: "Married, age 10+",
    member: "marital_status=married",
  },
  {
    topic: "Population",
    id: "population_by_birth_registration",
    title: "Birth registration",
    subtitle: "Registered, age 0–5",
    member: "birth_registration=registered",
  },
  {
    topic: "Education",
    id: "literacy_rate",
    title: "Literacy rate",
    subtitle: "Age 5+",
    measure: "literacy",
  },
  {
    topic: "Education",
    id: "population_5plus",
    title: "Population aged 5 and over",
    subtitle: "People",
  },
  {
    topic: "Education",
    id: "literate_population",
    title: "People who could read and write",
    subtitle: "Age 5+",
  },
  {
    topic: "Education",
    id: "population_by_education_level",
    title: "Education completed",
    subtitle: "Completed primary level",
    member: "education_level=primary",
  },
  {
    topic: "Education",
    id: "population_by_school_attendance",
    title: "School attendance",
    subtitle: "Attending, age 5–14",
    member: "school_attendance=attending",
  },
  { topic: "Households", id: "households", title: "Households", subtitle: "Total" },
  {
    topic: "Households",
    id: "households_by_size",
    title: "Household size",
    subtitle: "Four people",
    member: "household_size=4",
  },
  {
    topic: "Households",
    id: "households_by_facility",
    title: "Internet and other amenities",
    subtitle: "Internet at home",
    measure: "internet",
  },
  {
    topic: "Households",
    id: "households_by_drinking_water",
    title: "Drinking water source",
    subtitle: "Piped water on site",
    measure: "water",
  },
  {
    topic: "Households",
    id: "households_by_lighting",
    title: "Lighting source",
    subtitle: "Electricity",
    measure: "lighting",
  },
  {
    topic: "Households",
    id: "households_by_toilet",
    title: "Toilet type",
    subtitle: "Toilet access",
    measure: "toilet",
  },
  {
    topic: "Households",
    id: "households_by_cooking_fuel",
    title: "Cooking fuel",
    subtitle: "Firewood",
    measure: "wood",
  },
  {
    topic: "Households",
    id: "households_by_house_ownership",
    title: "Housing tenure",
    subtitle: "Owner-occupied",
    member: "house_ownership=owned",
  },
  {
    topic: "Households",
    id: "households_by_female_property",
    title: "Women’s property ownership",
    subtitle: "A woman owns house or land",
    measure: "property",
  },
  {
    topic: "Households",
    id: "households_by_roof_material",
    title: "Roof material",
    subtitle: "Galvanized sheet",
    member: "roof_material=galvanized_sheet",
  },
  {
    topic: "Households",
    id: "households_by_wall_material",
    title: "Outer wall material",
    subtitle: "Cement-bonded brick or stone",
    member: "outer_wall_material=cement_bonded_brick_stone",
  },
  {
    topic: "Employment",
    id: "population_by_economic_activity",
    title: "Economic activity",
    subtitle: "Employed, age 10+",
    measure: "work",
  },
  {
    topic: "Employment",
    id: "population_by_industry",
    title: "Work by industry",
    subtitle: "Farming, forestry or fishing",
    measure: "farm",
  },
  {
    topic: "Employment",
    id: "population_by_employment_status",
    title: "Employment status",
    subtitle: "Employees",
    member: "employment_status=employee",
  },
  {
    topic: "Employment",
    id: "population_by_occupation",
    title: "Work by occupation",
    subtitle: "Elementary occupations",
    member: "occupation=elementary",
  },
  {
    topic: "Migration",
    id: "absent_population_abroad",
    title: "Household members abroad",
    subtitle: "People",
  },
  {
    topic: "Migration",
    id: "absent_population_by_reason",
    title: "Reason for going abroad",
    subtitle: "Paid work",
    measure: "abroad",
  },
  {
    topic: "Migration",
    id: "absent_population_by_country",
    title: "Destination abroad",
    subtitle: "India",
    member: "absence_country=india",
  },
  {
    topic: "Budget",
    id: "federal_transfers_to_local_governments",
    title: "Federal grants",
    subtitle: "Allocated",
  },
  {
    topic: "Budget",
    id: "local_government_expenditure",
    title: "Local spending",
    subtitle: "Actual",
  },
];

export function forMeasure(key: Measure) {
  return directory.find(
    (i) => i.measure === (key === "female" || key === "male" ? "literacy" : key),
  )!;
}
export function period(t: Breakdown) {
  if (t.unit !== "npr_current")
    return (
      t.start.slice(0, 4) + (t.status === "projection" ? " projection" : " census")
    );
  const kind =
    t.status === "allocation"
      ? "Allocated"
      : t.id === "local_government_expenditure"
        ? "Spent"
        : "Released";
  return (
    kind + " · " + formatPeriod({ period_start: t.start, period_type: "fiscal_year" })
  );
}
export function headline(i: Indicator, tables: Breakdown[], place: ProfileRow) {
  const table = tables.find(
    (t) =>
      t.id === i.id &&
      t.status ===
        (i.id === "federal_transfers_to_local_governments" ? "allocation" : "actual"),
  );
  if (!table) throw new Error("Missing headline " + i.id + " in " + place.id);
  const n = table.rows.find((r) => r.member === (i.member ?? "all"))?.all;
  if (n == null) throw new Error("Missing category " + i.id + " in " + place.id);
  const money = table.unit === "npr_current";
  const value = money
    ? rupees(n)
    : i.measure
      ? rate(place, i.measure).toFixed(1) + "%"
      : formatNumber(n);
  return { value, caption: money ? period(table) : i.subtitle };
}
