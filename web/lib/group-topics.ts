/**
 * Census topics drawn as one ranked list of groups with a complete table.
 * The data for each is written by scripts/group-tables.mjs and loaded when a
 * reader opens the topic.
 */
export type GroupData = {
  names: string[];
  /** Whether each group also carries its count of women. */
  split: boolean;
  /** For each place: group, people and, where split, women, in turn. */
  places: Record<string, number[]>;
};

export type GroupTopic = {
  id: string;
  title: string;
  /** Column heading for the groups. */
  group: string;
  /** What the search box looks for. */
  plural: string;
  note: string;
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
    load: () =>
      import("../generated/groups/religion.json").then((m) => m.default as GroupData),
  },
];

export const groupSexes = ["All", "Women", "Men"] as const;
export type GroupSex = (typeof groupSexes)[number];
export type GroupRow = { name: string; people: number };

/** A place's groups, largest first, checked against its census population. */
export function groupRows(
  data: GroupData,
  place: string,
  population: number,
  sex: GroupSex = "All",
  residual?: string,
): GroupRow[] | null {
  const flat = data.places[place];
  if (!flat || (sex !== "All" && !data.split)) return null;
  const step = data.split ? 3 : 2;
  const rows: GroupRow[] = [];
  let total = 0;
  for (let i = 0; i < flat.length; i += step) {
    const [group, all, women] = flat.slice(i, i + step);
    total += all;
    rows.push({
      name: data.names[group],
      people: sex === "All" ? all : sex === "Women" ? women : all - women,
    });
  }
  if (total !== population) return null;
  return rows.sort(
    (a, b) =>
      Number(a.name === residual) - Number(b.name === residual) || b.people - a.people,
  );
}

export function groupShare(people: number, total: number) {
  const share = total ? (100 * people) / total : 0;
  return share > 0 && share < 0.05 ? "<0.1%" : share.toFixed(1) + "%";
}
