/*
  The sorting behind /rankings/, apart from the component so it can be tested
  against the published figures. The data is written by
  scripts/build-rankings.mjs, one private file per indicator.
*/
import { rupees } from "./budget";
import { formatNumber, formatPeriod } from "./format";
import { shareText } from "./breakdowns";
import { directory } from "./profile-directory";
import { quantileBreaks } from "./viz";
import { competitionRanks } from "./ranks";
import { compact } from "./search-normalize.mjs";

export type RankIndex = {
  id: string;
  unit: "share" | "percent" | "count" | "rupees";
  start: string;
  options: [id: string, label: string][];
}[];
export type RankPlaces = {
  provinces: [slug: string, name: string][];
  districts: [name: string, slug: string, province: number, ne: string | null][];
  locals: [
    name: string,
    slug: string,
    district: number,
    type: string,
    ne: string | null,
    ...aliases: string[],
  ][];
};
export type RankData = {
  /** What each share divides, one per place in the order of `locals`. */
  total?: number[];
  nepalTotal?: number;
  /** A place whose `total` is under this has no share worth ranking. */
  least?: number;
  /** One per option. `at` lists the places when some have no figure. */
  cols: { at?: number[]; n: number[]; nepal: number }[];
};

export type Order = "high" | "low" | "az";
export type RankedPlace = {
  at: number;
  name: string;
  href: string;
  /** "Rural municipality, Humla" */
  where: string;
  value?: number;
  rank?: number;
  /** Another place has exactly the same figure. */
  joint?: boolean;
};
export type RankMeasure = {
  id: string;
  topic: string;
  title: string;
  unit: RankIndex[number]["unit"];
  period: string;
  /** Who a share is of: "private households". */
  base: string;
  /** Religion, language or caste: shown as where people live, never as a rank. */
  group: boolean;
  options: { id: string; label: string }[];
  /** The option a reader sees first. */
  first: string;
};

const TYPE: Record<string, string> = {
  metropolitan: "Metropolitan city",
  sub_metropolitan: "Sub-metropolitan city",
  municipality: "Municipality",
  rural_municipality: "Rural municipality",
};

/** These follow the population order almost exactly; the literacy rate is ranked. */
const REPEATS = ["population_5plus", "literate_population"];
const MOVES = {
  topic: "Migration",
  id: "moved_within_nepal_rate",
  title: "Moved from elsewhere in Nepal",
};
const listed = directory
  .filter((entry) => !REPEATS.includes(entry.id))
  .flatMap((entry) =>
    entry.id === "absent_population_abroad" ? [MOVES, entry] : [entry],
  );

export const canRank = (id: string) => listed.some((entry) => entry.id === id);

const BASES: Record<string, string> = {
  literacy_rate: "people aged 5 and over",
  moved_within_nepal_rate: "residents",
};

const FOLLOWERS: Record<string, string> = {
  hindu: "Hindus",
  bouddha: "Buddhists",
  islam: "Muslims",
  kirat: "Kirat followers",
  christian: "Christians",
  prakriti: "Prakriti followers",
  bon: "Bon followers",
  jain: "Jains",
  bahai: "Bahais",
  sikha: "Sikhs",
};

/** What the list below shows. A people is a place on the map, not a score. */
export function headingOf(measure: RankMeasure, option: { id: string; label: string }) {
  if (measure.id === "population_by_religion")
    return `Where ${FOLLOWERS[option.id] ?? option.label + " followers"} live`;
  if (measure.id === "population_by_mother_tongue")
    return `Where ${option.label} is the mother tongue`;
  if (measure.id === "population_by_caste_ethnicity")
    return option.id === "foreigner"
      ? "Where foreigners live"
      : `Where ${option.label} people live`;
  return option.label ? `${measure.title}: ${option.label}` : measure.title;
}

/** The indicators offered, in the order and words of the place pages. */
export function rankMeasures(
  index: RankIndex,
  specs: Partial<Record<string, { base: string; member: string }>>,
): RankMeasure[] {
  return listed.map((entry) => {
    const found = index.find((i) => i.id === entry.id);
    if (!found) throw new Error("No ranking data for " + entry.id);
    const options = found.options.map(([id, label]) => ({ id, label }));
    const money = found.unit === "rupees";
    const member = specs[entry.id]?.member;
    return {
      id: entry.id,
      topic: entry.topic,
      title: entry.id === "population" ? "Population" : entry.title,
      unit: found.unit,
      base: specs[entry.id]?.base ?? BASES[entry.id] ?? "",
      group: /religion|mother_tongue|caste/.test(entry.id),
      period: money
        ? (entry.id === "local_government_expenditure" ? "Spent" : "Allocated") +
          " in " +
          formatPeriod({ period_start: found.start, period_type: "fiscal_year" })
        : found.start.slice(0, 4) + " Census",
      options,
      first: options.some((o) => o.id === "any")
        ? "any"
        : options.some((o) => o.id === member)
          ? member!
          : options[0].id,
    };
  });
}

export function valueText(unit: RankMeasure["unit"], value: number) {
  if (unit === "rupees") return rupees(value);
  if (unit === "count") return formatNumber(value);
  return shareText(value);
}

/** Every local government with its figure and its place among those that have one. */
export function rankAll(places: RankPlaces, data: RankData, option: number) {
  const col = data.cols[option];
  const values = new Map(col.n.map((n, i) => [col.at ? col.at[i] : i, n]));
  const share = (n: number, total: number) => (100 * n) / total;
  const rows: RankedPlace[] = places.locals.map(([name, slug, district, type], at) => {
    const [districtName, districtSlug, province] = places.districts[district];
    const n = values.get(at);
    return {
      at,
      name,
      href: `/np/${places.provinces[province][0]}/${districtSlug}/${slug}/`,
      where: `${TYPE[type]}, ${districtName}`,
      value:
        n === undefined || !data.total
          ? n
          : data.total[at] < (data.least ?? 0)
            ? undefined
            : share(n, data.total[at]),
    };
  });
  const ranks = competitionRanks(rows.map((r) => ({ id: r.href, value: r.value })));
  const sharing = new Map<number, number>();
  for (const rank of ranks.values()) sharing.set(rank, (sharing.get(rank) ?? 0) + 1);
  for (const row of rows) {
    row.rank = ranks.get(row.href);
    row.joint = row.rank !== undefined && sharing.get(row.rank)! > 1;
  }
  return {
    rows,
    ranked: ranks.size,
    top: rows.reduce((max, r) => Math.max(max, r.value ?? 0), 0),
    nepal: data.nepalTotal ? share(col.nepal, data.nepalTotal) : col.nepal,
  };
}

/**
 * The rows a reader asked for. Ranks stay those among every local government,
 * so a province's first place still says where it stands in Nepal. A place
 * without a figure is left out of a sorted list, where neither end would be
 * true of it, and found by name.
 */
export function selectRows(
  places: RankPlaces,
  rows: RankedPlace[],
  { order, province, query }: { order: Order; province: string; query: string },
) {
  const words = query.trim().split(/\s+/).map(compact).filter(Boolean);
  const shown = rows.filter((row) => {
    const [name, , district, , ne, ...aliases] = places.locals[row.at];
    const [districtName, , at, districtNe] = places.districts[district];
    if (province && places.provinces[at][0] !== province) return false;
    if (!words.length) return order === "az" || row.value !== undefined;
    const text = [name, ne, districtName, districtNe, ...aliases]
      .map(compact)
      .join(" ");
    return words.every((word) => text.includes(word));
  });
  const sign = order === "low" ? 1 : -1;
  return shown.sort((a, b) => {
    if (order === "az") return a.at - b.at;
    if (a.value === undefined || b.value === undefined)
      return Number(a.value === undefined) - Number(b.value === undefined);
    return sign * (a.value - b.value) || a.at - b.at;
  });
}

/**
 * Whether the first bars would all look the same length. Six places are 100.0%
 * Hindu and the 25th is above 99.9%; there a map says more than the bars.
 */
export function isLevel(rows: RankedPlace[]) {
  const values = rows.flatMap((r) => r.value ?? []).sort((a, b) => b - a);
  return values.length > 25 && values[24] >= 0.97 * values[0];
}

/** Steps for a share of people, so that a majority always looks like one. */
const STEPS: [top: number, breaks: number[]][] = [
  [50, [1, 10, 25, 50, 75]],
  [10, [0.5, 2, 5, 10, 25]],
  [0, [0.1, 0.5, 1, 2.5, 5]],
];

/** Where the map's shades change. */
export function mapBreaks(measure: RankMeasure, rows: RankedPlace[]) {
  const values = rows.flatMap((r) => r.value ?? []);
  const top = Math.max(0, ...values);
  if (measure.group)
    return STEPS.find(([from]) => top >= from)![1].filter((b) => b < top);
  return [...new Set(quantileBreaks(values).map((b) => Math.round(b * 10) / 10))];
}
