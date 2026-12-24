/**
 * Schools, students and teachers, from CEHRD's Flash I school census.
 *
 * Held from the generic accessors because Flash counts an academic year,
 * Baisakh to Chaitra (mid-April to mid-April), which a generic chart would
 * caption by the year it starts in: "2025" for 2025/26. Every figure here
 * carries its academic year as `label`.
 *
 * Students are counted where they study, so they are never divided by a
 * place's population; teachers are for community schools only, and for the
 * latest year only (docs/cehrd-flash.md says why).
 */

import { formatPeriod } from "./format";
import { table, type Observation } from "./data";

export const SCHOOLS_DATASET = "cehrd-flash";
export const SCHOOLS_INDICATORS = [
  "schools",
  "school_students",
  "community_school_teachers",
  "community_school_students_per_teacher",
] as const;

export const BANDS = [
  { id: "grades_1_5", name: "Grades 1-5", short: "1-5" },
  { id: "grades_6_8", name: "Grades 6-8", short: "6-8" },
  { id: "grades_9_10", name: "Grades 9-10", short: "9-10" },
  { id: "grades_11_12", name: "Grades 11-12", short: "11-12" },
] as const;

export type Split = { all: number; community: number; institutional: number };
export type Band = {
  id: string;
  name: string;
  short: string;
  students: Split;
  girls: number;
  /** Community schools, latest year only. Null where the year has none. */
  teachers: number | null;
  /** Of `teachers`, women. */
  women: number | null;
  /** Community students per community teacher. Null where there are no teachers. */
  perTeacher: number | null;
};
export type SchoolYear = {
  /** "2025/26" */
  label: string;
  start: string;
  schools: Split;
  students: Split;
  girls: number;
  teachers: { all: number; women: number } | null;
  bands: Band[];
};
export type Schools = {
  latest: SchoolYear;
  previous: SchoolYear | null;
};

let index: Promise<Map<string, Schools>> | undefined;

/** Every Flash figure, held from the generic accessors. */
export const schoolObservations = async (): Promise<Observation[]> =>
  (await table<Observation>("observations.parquet")).filter(
    (o) => o.dataset_id === SCHOOLS_DATASET,
  );

const schoolsIndex = () =>
  (index ??= schoolObservations().then((rows) => {
    // place -> period_start -> "indicator|dimension_key" -> value
    const cells = new Map<string, Map<string, Map<string, number>>>();
    const ends = new Map<string, string>();
    for (const o of rows) {
      if (!o.place_id) continue;
      if (o.value_numeric == null)
        throw new Error(`Empty school figure: ${o.observation_id}`);
      const start = String(o.period_start).slice(0, 10);
      ends.set(start, String(o.period_end).slice(0, 10));
      const place = cells.get(o.place_id) ?? new Map<string, Map<string, number>>();
      const year = place.get(start) ?? new Map<string, number>();
      year.set(`${o.indicator_id}|${o.dimension_key}`, o.value_numeric);
      place.set(start, year);
      cells.set(o.place_id, place);
    }
    const out = new Map<string, Schools>();
    for (const [id, years] of cells) {
      const read = (start: string): SchoolYear => {
        const own = years.get(start)!;
        const at = (key: string) => {
          const v = own.get(key);
          if (v === undefined) throw new Error(`Schools: ${id} ${start} lacks ${key}`);
          return v;
        };
        const maybe = (key: string) => own.get(key) ?? null;
        const students = (level: string, sex = "all"): Split => ({
          all: at(
            `school_students|school_level=${level}|school_management=all|sex=${sex}`,
          ),
          community: at(
            `school_students|school_level=${level}|school_management=community|sex=${sex}`,
          ),
          institutional: at(
            `school_students|school_level=${level}|school_management=institutional|sex=${sex}`,
          ),
        });
        const teachersAll = maybe("community_school_teachers|school_level=all|sex=all");
        return {
          label: formatPeriod({
            period_start: start,
            period_end: ends.get(start),
            period_type: "multi_year",
          }),
          start,
          schools: {
            all: at("schools|school_management=all"),
            community: at("schools|school_management=community"),
            institutional: at("schools|school_management=institutional"),
          },
          students: students("all"),
          girls: students("all", "female").all,
          teachers:
            teachersAll == null
              ? null
              : {
                  all: teachersAll,
                  women: at("community_school_teachers|school_level=all|sex=female"),
                },
          bands: BANDS.map((b) => ({
            ...b,
            students: students(b.id),
            girls: students(b.id, "female").all,
            teachers: maybe(`community_school_teachers|school_level=${b.id}|sex=all`),
            women: maybe(`community_school_teachers|school_level=${b.id}|sex=female`),
            perTeacher: maybe(
              `community_school_students_per_teacher|school_level=${b.id}`,
            ),
          })),
        };
      };
      const starts = [...years.keys()].sort();
      out.set(id, {
        latest: read(starts.at(-1)!),
        previous: starts.length > 1 ? read(starts.at(-2)!) : null,
      });
    }
    return out;
  }));

export async function schoolsFor(placeId: string): Promise<Schools | null> {
  return (await schoolsIndex()).get(placeId) ?? null;
}

/** Percent change, one decimal, or null when there is no earlier year. */
export const changeOf = (now: number, before: number | undefined) =>
  before ? Math.round(((now - before) / before) * 1000) / 10 : null;
