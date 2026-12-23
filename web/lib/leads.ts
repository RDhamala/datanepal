/**
 * What to show beside a table that has no single figure: its largest group.
 *
 * `leads` and `leads-local` hold a name and a percentage for each of these, in
 * this order, for every place. See writeLeads in scripts/build-explorer.mjs.
 */
export const leadIds = [
  "age_sex",
  "population_by_religion",
  "population_by_mother_tongue",
  "population_by_caste_ethnicity",
  "population_by_industry",
  "population_by_school_attendance",
  "population_by_education_level",
];

export type Leads = { names: string[]; places: Record<string, number[]> };

export function leadOf(leads: Leads | undefined, place: string, id: string) {
  const cells = leads?.places[place];
  const at = 2 * leadIds.indexOf(id);
  return cells && at >= 0
    ? { name: leads.names[cells[at]], share: cells[at + 1].toFixed(1) + "%" }
    : undefined;
}
