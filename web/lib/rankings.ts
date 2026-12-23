/*
  The sorting behind /rankings/, apart from the component so it can be tested
  against the published figures. The data is written by
  scripts/build-rankings.mjs, one private file per indicator.
*/
import { rupees } from "./budget";
import { formatNumber, formatPeriod } from "./format";
import { shareText } from "./breakdowns";
import { directory } from "./profile-directory";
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
};
export type RankMeasure = {
  id: string;
  topic: string;
  title: string;
  unit: RankIndex[number]["unit"];
  period: string;
  /** Who a share is of: "private households". */
  base: string;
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

export const canRank = (id: string) => directory.some((entry) => entry.id === id);

/** The indicators offered, in the order and words of the place pages. */
export function rankMeasures(
  index: RankIndex,
  specs: Partial<Record<string, { base: string; member: string }>>,
): RankMeasure[] {
  return directory.map((entry) => {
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
      base:
        specs[entry.id]?.base ??
        (entry.id === "literacy_rate" ? "people aged 5 and over" : ""),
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
      value: n === undefined || !data.total ? n : share(n, data.total[at]),
    };
  });
  const ranks = competitionRanks(rows.map((r) => ({ id: r.href, value: r.value })));
  for (const row of rows) row.rank = ranks.get(row.href);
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
