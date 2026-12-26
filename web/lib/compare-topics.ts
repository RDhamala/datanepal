import type { Comparison } from "./comparisons";
import { againstNepal } from "./estimate";
import { groupRows, type GroupData } from "./group-data";
import { groupTopics, peopleIn } from "./group-topics";
import { leadOf, type Leads } from "./leads";
import { povertyOf, type Place } from "./place-stories";

/*
  The topics /compare/ draws in a form of their own, because one number a place
  would say too much: an estimate has a likely range, a census table has many
  groups, and disaster, rainfall and health records each stop somewhere.
  scripts/compare-topics.mjs writes the figures.
*/

/** One colour a place, in the order chosen. Names are always printed too. */
export const placeColors = ["#174f88", "#b42040", "#007365", "#714792", "#97540c"];

/** Incidents, deaths, injuries, houses destroyed. */
export type DisasterCounts = number[];
export type TopicFigures = {
  /** Households where a woman owns the house or land, of all households. */
  property: number[];
  /** Employees, of everyone who worked. */
  employees: number[];
  /** Public primary care, public hospitals, all public, everything listed. */
  health: number[];
  /** 2018 to 2022. Null where the register has no record, which is not zero. */
  disasters: DisasterCounts | null;
  /** 2018 to 2025. Not published for local governments. */
  allYears?: DisasterCounts;
  /** Average year, average monsoon, latest monsoon. None for local governments. */
  rain?: number[];
};
export type Meta = {
  health: string;
  monsoon: number;
  sources: Record<string, string[]>;
};
export type Loaded = {
  meta: Meta;
  figures: Record<string, TopicFigures>;
  /** The largest group in each census table, one file a level. */
  leads: Leads[];
};

export type TopicKind = "range" | "groups" | "health" | "disasters" | "rain";
export type Topic = { id: string; title: string; topic: string; kind: TopicKind };

export async function loadTopics(local: boolean): Promise<Loaded> {
  const [meta, ...files] = await Promise.all([
    import("@/generated/compare-meta.json"),
    import("@/generated/compare-topics.json"),
    import("@/generated/leads.json"),
    ...(local
      ? [
          import("@/generated/compare-topics-local.json"),
          import("@/generated/leads-local.json"),
        ]
      : []),
  ]);
  const at = (i: number) => files[i]?.default as unknown;
  return {
    meta: meta.default,
    figures: { ...(at(0) as object), ...(at(2) as object) },
    leads: [at(1), at(3)].filter(Boolean) as Leads[],
  };
}

export const largestGroup = (loaded: Loaded, p: Place, id: string) =>
  loaded.leads.map((l) => leadOf(l, p.id, id)).find(Boolean);

const anyLocal = (places: Place[]) => places.some((p) => p.level === 3);

/** Known from the places alone, so the tabs do not move when figures arrive. */
export function topicsFor(places: Place[]): Topic[] {
  return [
    { id: "poverty_rate", title: "Poverty rate", topic: "Economy", kind: "range" },
    ...groupTopics.map((g): Topic => ({
      id: g.id,
      title: g.title,
      topic: g.topic ?? (g.total ? "Labour" : "Communities"),
      kind: "groups",
    })),
    {
      id: "health_facilities",
      title: "Public health posts and basic health centres",
      topic: "Health",
      kind: "health",
    },
    {
      id: "disaster_deaths",
      title: "Deaths in disasters",
      topic: "Environment",
      kind: "disasters",
    },
    ...(anyLocal(places)
      ? []
      : [
          {
            id: "rainfall_annual",
            title: "Rainfall in an average year",
            topic: "Environment",
            kind: "rain",
          } as const,
        ]),
  ];
}

/** The two newer census shares that are one plain figure a place. */
export function shareComparisons(places: Place[], loaded: Loaded): Comparison[] {
  const make = (
    id: string,
    title: string,
    topic: string,
    note: string,
    pick: (f: TopicFigures) => number[],
  ): Comparison => {
    const cells = places.map((p) => {
      const [n, of] = pick(loaded.figures[p.id]);
      const value = (100 * n) / of;
      return { year: 2021, value, text: value.toFixed(1) + "%" };
    });
    return {
      id,
      note,
      story: {
        id,
        title,
        topic,
        note,
        period: "2021 Census",
        status: "Rate",
        source: "National Statistics Office",
        url: "https://censusresults.nsonepal.gov.np/",
        dataset: "nso-nphc-2021",
        text: cells[0].text,
        points: [cells[0]],
      },
      periods: [{ year: 2021, label: "2021", cells }],
    };
  };
  return [
    make(
      "households_by_female_property",
      "Women’s property ownership",
      "Housing",
      "Households where at least one woman owns the house, land or both.",
      (f) => f.property,
    ),
    make(
      "population_by_employment_status",
      "Working as an employee",
      "Labour",
      "Out of everyone aged 10 and over who did any work in the year before the census.",
      (f) => f.employees,
    ),
  ];
}

/** Public primary care facilities for every 10,000 people of the 2021 census. */
export const healthRate = (p: Place, f: TopicFigures) =>
  (1e4 * f.health[0]) / p.values[5];

/**
 * Deaths over the years every chosen place has. A rate is worked out only for
 * districts and wider: in one local government a single disaster would set it.
 */
export function disasterView(places: Place[], loaded: Loaded) {
  const local = anyLocal(places);
  return {
    local,
    period: local ? "2018 to 2022" : "2018 to 2025",
    rows: places.map((p) => {
      const f = loaded.figures[p.id];
      const counts = local ? f.disasters : f.allYears!;
      return {
        counts,
        rate: counts && !local ? (1e5 * counts[1]) / 8 / p.values[5] : null,
      };
    }),
  };
}

/** Whether two estimates differ by more than their likely ranges allow. */
export function povertyVerdict(p: Place, reference: Place) {
  const standing = againstNepal(povertyOf(p), povertyOf(reference));
  return standing === "unclear"
    ? `Ranges overlap: no clear difference from ${reference.name}`
    : `Clearly ${standing === "above" ? "higher" : "lower"} than ${reference.name}`;
}

export type GroupLine = {
  name: string;
  /** People in each place, or null where the source leaves the group out. */
  people: (number | null)[];
};

/**
 * One line a group across the chosen places, largest in the reference first.
 * Null when a table does not add up to the count it divides.
 */
export function compareGroups(
  data: GroupData,
  places: Place[],
  topic: string,
): { lines: GroupLine[]; totals: number[]; shown: GroupLine[] } | null {
  const spec = groupTopics.find((g) => g.id === topic)!;
  const totals = places.map((p) => peopleIn(spec, p));
  const tables = places.map((p, i) => groupRows(data, p.id, totals[i]));
  if (tables.some((t) => !t)) return null;
  const maps = tables.map((t) => new Map(t!.map((r) => [r.name, r.people])));
  const share = (line: GroupLine, i: number) => (line.people[i] ?? 0) / totals[i];
  const lines = [...new Set(maps.flatMap((m) => [...m.keys()]))]
    .map((name) => ({ name, people: maps.map((m) => m.get(name) ?? null) }))
    .sort(
      (a, b) =>
        Number(a.name === spec.residual) - Number(b.name === spec.residual) ||
        share(b, 0) - share(a, 0) ||
        Math.max(...totals.map((_, i) => share(b, i))) -
          Math.max(...totals.map((_, i) => share(a, i))),
    );
  // Every place's own largest group is always drawn, then the largest anywhere.
  const named = lines.filter((l) => l.name !== spec.residual);
  const peak = (l: GroupLine) => Math.max(...totals.map((_, i) => share(l, i)));
  const chosen = new Set(
    totals.map((_, i) => named.reduce((a, b) => (share(b, i) > share(a, i) ? b : a))),
  );
  for (const line of [...named].sort((a, b) => peak(b) - peak(a))) {
    if (chosen.size >= 6) break;
    chosen.add(line);
  }
  return { lines, totals, shown: named.filter((l) => chosen.has(l)) };
}
