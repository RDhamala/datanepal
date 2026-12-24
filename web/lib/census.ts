import type { CompositionData, Observation } from "./data";
import type { BySex } from "./editorial";
import { formatNumber } from "./format";

/*
  Shaping the census person and household tables for a place page.

  These are partitions: every member of a table sums to its total, so each is
  drawn as one bar to 100%. The ramp has four shades and the tables have up to
  nine categories, so a bar shows at most four parts. A repeated shade would
  make two different categories read as one; every category is in the table.
*/

export type Part = { label: string; value: number };

/**
 * The largest `n` named slices, then everything else as one, largest first.
 *
 * The source's own "other" category always goes into the remainder rather than
 * competing for a slot: otherwise a bar could show NSO's "Other" beside our
 * "Other (2)", two buckets of the same name meaning different things.
 */
export function topParts(
  slices: { id: string; label: string; value: number }[],
  n: number,
): Part[] {
  const named = slices
    .filter((s) => s.value > 0 && s.id !== "other")
    .sort((a, b) => b.value - a.value);
  const rest = [
    ...named.slice(n),
    ...slices.filter((s) => s.value > 0 && s.id === "other"),
  ];
  const head = named.slice(0, n).map(({ label, value }) => ({ label, value }));
  if (rest.length === 0) return head;
  if (rest.length === 1)
    return [...head, { label: rest[0].label, value: rest[0].value }];
  return [
    ...head,
    {
      label: `Other (${rest.length} categories)`,
      value: rest.reduce((sum, s) => sum + s.value, 0),
    },
  ];
}

/**
 * Ordered groups of a partition's members. Members in no group are left out
 * of the bar and reported as `excluded`, never folded into a group they do not
 * belong to: "no level" is not a kind of primary education.
 */
export function groupParts(
  data: CompositionData,
  groups: { label: string; ids: string[] }[],
): { parts: Part[]; total: number; excluded: number } {
  const valueOf = (id: string) => data.slices.find((s) => s.id === id)?.value ?? 0;
  const parts = groups.map((g) => ({
    label: g.label,
    value: g.ids.reduce((sum, id) => sum + valueOf(id), 0),
  }));
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  return { parts, total, excluded: data.total - total };
}

export const EDUCATION_GROUPS = [
  { label: "Up to primary (grade 5)", ids: ["early_childhood", "primary"] },
  { label: "Grades 6–10", ids: ["lower_secondary", "upper_secondary"] },
  { label: "SLC/SEE or intermediate", ids: ["slc_see", "intermediate"] },
  { label: "Graduate or above", ids: ["graduate", "postgraduate"] },
];

/** School attendance, with "not stated" left out of the bar. */
export const ATTENDANCE_GROUPS = [
  { label: "Attending school", ids: ["attending"] },
  { label: "Attended before", ids: ["attended_before"] },
  { label: "Never attended", ids: ["never_attended"] },
];

export const ACTIVITY_GROUPS = [
  { label: "Employed", ids: ["employed"] },
  { label: "Unemployed", ids: ["unemployed"] },
  { label: "Not usually active", ids: ["not_usually_active"] },
  { label: "Not economically active", ids: ["not_economically_active"] },
];

/** Categories of women's ownership, with "not stated" left out of the bar. */
export const PROPERTY_GROUPS = [
  { label: "House and land", ids: ["house_and_land"] },
  { label: "Land only", ids: ["land_only"] },
  { label: "House only", ids: ["house_only"] },
  { label: "Neither", ids: ["none"] },
];

export const STATUS_GROUPS = [
  { label: "Own-account worker", ids: ["own_account"] },
  { label: "Employee", ids: ["employee"] },
  { label: "Family worker", ids: ["family_worker"] },
  { label: "Employer", ids: ["employer"] },
];

/** Marital status, divorced and separated together: both are small. */
export const MARITAL_GROUPS = [
  { label: "Married", ids: ["married"] },
  { label: "Never married", ids: ["never_married"] },
  { label: "Widowed", ids: ["widowed"] },
  { label: "Divorced or separated", ids: ["divorced", "separated"] },
];

export const BIRTH_GROUPS = [
  { label: "Registered", ids: ["registered"] },
  { label: "Not registered", ids: ["not_registered"] },
];

/** Disability members that are not a disability. */
export const NOT_DISABLED = new Set(["none", "not_stated"]);

/**
 * Household sizes, grouped in pairs so the bar's four parts cover all nine
 * members. The ordering is the size itself, so the groups keep it.
 */
export const SIZE_GROUPS = [
  { label: "1–2 people", ids: ["1", "2"] },
  { label: "3–4 people", ids: ["3", "4"] },
  { label: "5–6 people", ids: ["5", "6"] },
  { label: "7 or more", ids: ["7", "8", "9_plus"] },
];

export const pct = (part: number, whole: number) =>
  `${((part / whole) * 100).toFixed(1)}%`;

/** A table row per member: label, then all, female and male. */
export function bySexRows(d: BySex): string[][] {
  const of = (c: CompositionData, id: string) =>
    formatNumber(c.slices.find((s) => s.id === id)?.value ?? 0);
  return d.all.slices.map((s) => [
    s.label,
    formatNumber(s.value),
    of(d.female, s.id),
    of(d.male, s.id),
  ]);
}

// A household reports members abroad, including children. The denominator
// for the sex breakdown is the reported total for the same census.
export function abroadBySex(
  rows: Pick<
    Observation,
    "status" | "dimension_key" | "period_start" | "value_numeric" | "dataset_id"
  >[],
  period: string,
  total: number,
) {
  const cells = rows.filter(
    (row) => row.status === "actual" && row.period_start.slice(0, 4) === period,
  );
  if (
    total <= 0 ||
    cells.length !== 3 ||
    new Set(cells.map((r) => r.dataset_id)).size !== 1
  )
    return null;
  const at = (sex: string) =>
    cells.find((row) => row.dimension_key === "sex=" + sex)?.value_numeric;
  const female = at("female"),
    male = at("male");
  if (
    at("all") !== total ||
    female == null ||
    male == null ||
    female < 0 ||
    male < 0 ||
    female + male !== total
  )
    return null;
  return [
    { label: "Female", value: female },
    { label: "Male", value: male },
  ];
}
