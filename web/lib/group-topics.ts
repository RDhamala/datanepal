/**
 * Census topics drawn as one ranked list of groups with a complete table.
 * The data for each is written by scripts/group-tables.mjs and loaded when a
 * reader opens the topic.
 */
export type GroupData = {
  names: string[];
  /** Position in `names` of the row holding every withheld group, or -1. */
  combined: number;
  /** For each place, group and people in turn, largest first. */
  places: Record<string, (number | null)[]>;
};

export type GroupTopic = {
  id: string;
  title: string;
  /** Column heading, and what the search box looks for. */
  group: string;
  plural: string;
  note: string;
  /** Published alongside the table wherever a group is withheld. */
  withheld: string;
  /** Name of a row that is a remainder rather than a group, so never ranked. */
  residual?: string;
  load: () => Promise<GroupData>;
};

export const groupTopics: GroupTopic[] = [
  {
    id: "population_by_religion",
    title: "Religion",
    group: "Religion",
    plural: "religions",
    note: "Residents by religion, using the census’s own categories and spellings.",
    withheld:
      "Where a group has one to nine people, the smallest groups are shown as one combined figure.",
    load: () =>
      import("@/generated/groups/religion.json").then((m) => m.default as GroupData),
  },
];

export type GroupRow = {
  name: string;
  /** Null when the figure is only published as part of the combined row. */
  people: number | null;
  combined: boolean;
};

/** A place's rows, checked against its census population. */
export function groupRows(
  data: GroupData,
  place: string,
  population: number,
  residual?: string,
) {
  const flat = data.places[place];
  if (!flat) return null;
  const rows: GroupRow[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const group = flat[i]!;
    rows.push({
      name: data.names[group],
      people: flat[i + 1],
      combined: group === data.combined,
    });
  }
  const total = rows.reduce((sum, r) => sum + (r.people ?? 0), 0);
  if (total !== population) return null;
  // Largest first, then what is not one group: a remainder, or the combined
  // row followed by the groups inside it.
  const rank = (r: GroupRow) =>
    r.people === null ? 2 : r.combined || r.name === residual ? 1 : 0;
  return rows.sort((a, b) => rank(a) - rank(b));
}

export function groupShare(people: number, total: number) {
  const share = (100 * people) / total;
  return share > 0 && share < 0.05 ? "<0.1%" : share.toFixed(1) + "%";
}
