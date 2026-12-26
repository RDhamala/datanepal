import { country, dimensionMembers, table, type Observation } from "./data";

/*
  MoCTCA's tourism statistics, as the Tourism hub draws them. Everything is
  national: protected areas are a breakdown of Nepal's figure, not places
  (catalog/sources/moctca-tourism-statistics.yml says why).

  Each breakdown is read for one year and returned with the year's total as
  the publisher prints it. Parts are never summed into a total here, because
  in a few years the source's parts and total differ by a handful.
*/

export const ARRIVALS = "tourist_arrivals";
export const PARK_VISITORS = "protected_area_foreign_visitors";
const TEAMS = "mountaineering_teams";
const CLIMBERS = "mountaineering_climbers";
const DATASET = "moctca-tourism-statistics";

export type TourismPart = { id: string; name: string; value: number };

export type TourismSplit = {
  year: number;
  /** The year's total as published, the `all` member. */
  total: number;
  /** Largest first, except a remainder ("other"), which comes last. */
  parts: TourismPart[];
};

/** One permit-issuing body's teams and climbers, by sex. */
export type Permits = {
  id: string;
  name: string;
  teams: number;
  climbers: number;
  women: number;
  men: number;
};

export type Tourism = {
  /** The newest year with every month, January first. */
  months: { year: number; values: number[] };
  /** The year before it, for comparison. Null if any month is missing. */
  monthsBefore: { year: number; values: number[] } | null;
  nationality: TourismSplit;
  purpose: TourismSplit;
  parks: TourismSplit;
  /** Climbing permits in the one year published, each body then both. */
  permits: { year: number; bodies: Permits[]; all: Permits };
};

const yearOf = (o: Observation) => Number(o.period_start.slice(0, 4));
const REMAINDER = new Set(["other_countries", "other"]);

let cached: Promise<Tourism | null> | undefined;

/** Null when the dataset is not in this export. */
export const tourism = (): Promise<Tourism | null> => (cached ??= read());

async function read(): Promise<Tourism | null> {
  const [rows, np, members] = await Promise.all([
    table<Observation>("observations.parquet"),
    country(),
    dimensionMembers(),
  ]);
  const ours = rows.filter(
    (o) =>
      o.dataset_id === DATASET &&
      o.place_id === np?.place_id &&
      o.value_numeric != null,
  );
  if (!ours.length) return null;
  const names = new Map(
    members.map((m) => [`${m.dimension_id}=${m.member_id}`, m.name_en]),
  );

  const byMonth = new Map<number, number[]>();
  for (const o of ours) {
    if (o.indicator_id !== ARRIVALS || o.period_type !== "month") continue;
    const list = byMonth.get(yearOf(o)) ?? [];
    list[Number(o.period_start.slice(5, 7)) - 1] = o.value_numeric!;
    byMonth.set(yearOf(o), list);
  }
  const whole = [...byMonth]
    .filter(([, v]) => v.length === 12 && Array.from(v).every((x) => x != null))
    .sort((a, b) => a[0] - b[0]);
  if (!whole.length) throw new Error("Tourist arrivals: no year has all twelve months");
  const [year, values] = whole.at(-1)!;
  const before = byMonth.get(year - 1);

  const split = (indicator: string, dimension: string): TourismSplit => {
    const yearly = ours.filter(
      (o) =>
        o.indicator_id === indicator &&
        o.period_type === "year" &&
        o.dimension_key.startsWith(`${dimension}=`),
    );
    const newest = Math.max(...yearly.map(yearOf));
    const inYear = yearly.filter((o) => yearOf(o) === newest);
    const total = inYear.find((o) => o.dimension_key === `${dimension}=all`);
    // A breakdown without its published total would be drawn as shares of
    // whatever its parts happen to sum to.
    if (!total) throw new Error(`${indicator}: no ${dimension}=all in ${newest}`);
    const parts = inYear
      .filter((o) => o !== total)
      .map((o) => ({
        id: o.dimension_key.split("=")[1],
        name: names.get(o.dimension_key) ?? o.dimension_key,
        value: o.value_numeric!,
      }))
      .sort(
        (a, b) =>
          Number(REMAINDER.has(a.id)) - Number(REMAINDER.has(b.id)) ||
          b.value - a.value,
      );
    return { year: newest, total: total.value_numeric!, parts };
  };

  const permitRows = ours.filter(
    (o) => o.indicator_id === TEAMS || o.indicator_id === CLIMBERS,
  );
  const permitYear = Math.max(...permitRows.map(yearOf));
  const cell = (indicator: string, body: string, sex: string) => {
    const o = permitRows.find(
      (r) =>
        r.indicator_id === indicator &&
        yearOf(r) === permitYear &&
        r.dimension_key === `permit_authority=${body}|sex=${sex}`,
    );
    if (!o) throw new Error(`${indicator}: no ${body} ${sex} in ${permitYear}`);
    return o.value_numeric!;
  };
  const permitsOf = (body: string): Permits => ({
    id: body,
    name: names.get(`permit_authority=${body}`) ?? body,
    teams: cell(TEAMS, body, "all"),
    climbers: cell(CLIMBERS, body, "all"),
    women: cell(CLIMBERS, body, "female"),
    men: cell(CLIMBERS, body, "male"),
  });

  return {
    months: { year, values },
    monthsBefore:
      before?.length === 12 && Array.from(before).every((x) => x != null)
        ? { year: year - 1, values: before }
        : null,
    nationality: split(ARRIVALS, "nationality"),
    purpose: split(ARRIVALS, "visit_purpose"),
    parks: split(PARK_VISITORS, "protected_area"),
    permits: {
      year: permitYear,
      bodies: [permitsOf("dot"), permitsOf("nma")],
      all: permitsOf("all"),
    },
  };
}
