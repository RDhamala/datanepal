/*
  Which measure /compare/ ranks by, kept out of the component so it can be
  tested against the shipped comparison index.

  A reader's choice, from the address (`?m=`), wins when it names a measure the
  index carries. Without one: when the places sit at different levels -- a
  municipality against its district, a province against Nepal -- a count
  mostly measures size, so the default is a rate every chosen place publishes,
  if there is one. Otherwise population, which is what the page always opened
  on.
*/

/** Administrative level, for deciding whether two places are like for like. */
export const LEVEL: Record<string, string> = {
  country: "country",
  province: "province",
  district: "district",
  metropolitan: "local",
  sub_metropolitan: "local",
  municipality: "local",
  rural_municipality: "local",
};

type MeasureLike = { id: string; name: string; additive: boolean };
/** [path, name, nameNe, type, ancestors, values, …] as in compare-index.json */
type RowLike = readonly [
  string,
  string,
  string | null,
  string,
  string[],
  (number | null)[],
  ...unknown[],
];

export function pickMeasure(
  measures: MeasureLike[],
  rows: RowLike[],
  requested: string | null,
): {
  measure: string;
  chosen: string | null;
  commonRate: MeasureLike | undefined;
  mixedLevels: boolean;
} {
  const mixedLevels = new Set(rows.map((r) => LEVEL[r[3]] ?? r[3])).size > 1;
  const chosen = measures.some((m) => m.id === requested) ? requested : null;
  const commonRate = mixedLevels
    ? measures.find(
        (m, i) =>
          !m.additive && rows.every((r) => r[5][i] !== null && r[5][i] !== undefined),
      )
    : undefined;
  return {
    measure: chosen ?? commonRate?.id ?? "population",
    chosen,
    commonRate,
    mixedLevels,
  };
}
