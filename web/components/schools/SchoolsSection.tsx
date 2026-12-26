import {
  childrenOf,
  country,
  metricMapFor,
  places,
  provinces,
  type Place,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { LOCAL_TYPES } from "@/lib/place";
import {
  changeOf,
  schoolsFor,
  type Band,
  type SchoolYear,
  type Schools,
} from "@/lib/schools";
import type { Unit } from "@/lib/types";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import "@/app/(en)/charts.css";

/*
  Schools, students and teachers, from CEHRD's Flash I school census.

  Students are counted where they study, so a town with big schools gains
  pupils from the places around it: no figure here is divided by a place's
  population. Community and institutional (private) schools are always drawn
  apart. Teachers are for community schools only, which is also what students
  per teacher compares.
*/

const SOURCE = "CEHRD, Flash I report";
const ABOUT =
  "Students enrolled in grades 1 to 12 at the start of the academic year, as schools report them to the education ministry's school census (IEMIS). They are counted where the school is, not where the student lives. Community schools are government-funded; institutional schools are private.";
const RATIO_ABOUT =
  "Students in community schools divided by the teachers working in them, for each band of grades, in 2025/26. Teachers paid from any source are counted. Private schools are left out: CEHRD's 2025/26 private-school teacher figures repeat the year before.";
const SCHOOLS_ABOUT =
  "Schools teaching any of grades 1 to 12 that reported to the education ministry's school census at the start of the year. Community schools are government-funded; institutional schools are private. Early childhood centres on their own are not counted.";
const MAP_HEADING: Record<string, string> = {
  schools: "Schools",
  school_students: "Students",
  community_school_teachers: "Women teachers",
  community_school_students_per_teacher: "Students per teacher",
  all: "Schools",
};
const TEACHER_ABOUT =
  "Teachers working in community (government-funded) schools at the start of 2025/26, by the grades they teach, whether on an approved post or paid from a local or private grant. Private-school teachers are not shown: CEHRD's 2025/26 figures for them repeat the year before.";
const PERCENT: Unit = {
  unit_id: "percent",
  unit_kind: "ratio",
  symbol: "%",
  name_en: "percent",
  currency_code: null,
  price_basis: null,
};
const COUNT: Unit = {
  unit_id: "count",
  unit_kind: "count",
  symbol: null,
  name_en: "schools",
  currency_code: null,
  price_basis: null,
};
const RATIO: Unit = {
  unit_id: "ratio",
  unit_kind: "ratio",
  symbol: null,
  // Blank, so the map legend reads "Per teacher, grades 1-5" rather than
  // repeating "students per teacher" after it.
  name_en: "",
  currency_code: null,
  price_basis: null,
};

const one = (v: number) => v.toFixed(1);
const pct = (part: number, whole: number) => Math.round((100 * part) / whole);
const nameOf = (p: Place) =>
  p.place_type === "district" ? `${p.name_en} District` : p.name_en;
/** "5.3% more students than", "2.5% fewer students than", "as many students as". */
const moreOrFewer = (v: number) =>
  v === 0
    ? "as many students as"
    : `${Math.abs(v)}% ${v > 0 ? "more" : "fewer"} students than`;

type Row = { place: Place; schools: Schools };

async function rowsOf(list: Place[]): Promise<Row[]> {
  const rows = await Promise.all(
    list.map(async (place) => {
      const schools = await schoolsFor(place.place_id);
      return schools ? { place, schools } : null;
    }),
  );
  return rows.filter((r): r is Row => r !== null);
}

/** Students by band of grades, community and private drawn apart. */
function Students({
  place,
  year,
  previous,
}: {
  place: Place;
  year: SchoolYear;
  previous: SchoolYear | null;
}) {
  const max = Math.max(1, ...year.bands.map((b) => b.students.all));
  const change = changeOf(year.students.all, previous?.students.all);
  const share = pct(year.students.institutional, year.students.all);
  return (
    <ChartFrame
      title={`Students by grade, ${year.label}`}
      finding={
        year.students.all === 0
          ? `No students are recorded in ${nameOf(place)}.`
          : `${share}% are in private schools${change == null ? "" : `, with ${moreOrFewer(change)} in ${previous!.label}`}.`
      }
      accent={readerBlue}
      source={SOURCE}
      status="School census"
      about={ABOUT}
      table={
        <KitTable
          caption={`Students in ${place.name_en} by grade and school, ${previous ? `${previous.label} and ` : ""}${year.label}`}
          minWidth="min-w-[30rem]"
          columns={[
            { label: "Grades" },
            { label: "Community", numeric: true },
            { label: "Private", numeric: true },
            { label: "Girls", numeric: true },
            { label: `All, ${year.label}`, numeric: true },
            ...(previous ? [{ label: `All, ${previous.label}`, numeric: true }] : []),
          ]}
          rows={[
            ...year.bands.map((b, i) => ({
              key: b.id,
              cells: [
                b.name,
                formatNumber(b.students.community),
                formatNumber(b.students.institutional),
                formatNumber(b.girls),
                formatNumber(b.students.all),
                ...(previous ? [formatNumber(previous.bands[i].students.all)] : []),
              ],
            })),
            {
              key: "all",
              cells: [
                "Grades 1-12",
                formatNumber(year.students.community),
                formatNumber(year.students.institutional),
                formatNumber(year.girls),
                formatNumber(year.students.all),
                ...(previous ? [formatNumber(previous.students.all)] : []),
              ],
            },
          ]}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-two-key">
          <i /> Community <i /> Private
        </p>
        <ul className="dn-parts dn-two">
          {year.bands.map((b) => (
            <li key={b.id}>
              <span>{b.name}</span>
              <small>
                {b.students.all > 0 &&
                  `${pct(b.students.institutional, b.students.all)}% private`}
              </small>
              <strong>{formatNumber(b.students.all)}</strong>
              <div aria-hidden="true">
                <b style={{ width: `${(100 * b.students.community) / max}%` }} />
                <b style={{ width: `${(100 * b.students.institutional) / max}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** Community students per community teacher, by band, beside Nepal's. */
function PerTeacher({
  place,
  year,
  nepal,
}: {
  place: Place;
  year: SchoolYear;
  nepal: SchoolYear;
}) {
  const bands = year.bands.filter((b) => b.perTeacher != null);
  if (!bands.length) return null;
  const max = Math.max(
    ...bands.map((b) => b.perTeacher!),
    ...nepal.bands.map((b) => b.perTeacher ?? 0),
  );
  const isNepal = year === nepal;
  const first = bands[0];
  const theirs = nepal.bands.find((b) => b.id === first.id)!.perTeacher!;
  return (
    <ChartFrame
      title={`Students per teacher in community schools, ${year.label}`}
      finding={
        isNepal
          ? `${one(first.perTeacher!)} in ${first.name.toLowerCase()}, rising to ${one(bands.at(-1)!.perTeacher!)} in ${bands.at(-1)!.name.toLowerCase()}.`
          : `${one(first.perTeacher!)} in ${first.name.toLowerCase()}, against ${one(theirs)} across Nepal.`
      }
      accent={readerBlue}
      source={SOURCE}
      status="Calculated"
      about={RATIO_ABOUT}
      table={
        <KitTable
          caption={`Students per teacher in community schools in ${place.name_en}, ${year.label}`}
          columns={[
            { label: "Grades" },
            { label: "Students", numeric: true },
            { label: "Teachers", numeric: true },
            { label: "Per teacher", numeric: true },
            ...(isNepal ? [] : [{ label: "Nepal", numeric: true }]),
          ]}
          rows={year.bands.map((b, i) => ({
            key: b.id,
            cells: [
              b.name,
              formatNumber(b.students.community),
              formatNumber(b.teachers ?? 0),
              b.perTeacher == null ? "No teacher" : one(b.perTeacher),
              ...(isNepal ? [] : [one(nepal.bands[i].perTeacher!)]),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <ul className="dn-parts">
          {bands.map((b) => (
            <li key={b.id}>
              <span>{b.name}</span>
              <small>
                {isNepal
                  ? `${formatNumber(b.teachers!)} teachers`
                  : `Nepal ${one(nepal.bands.find((n) => n.id === b.id)!.perTeacher!)}`}
              </small>
              <strong>{one(b.perTeacher!)}</strong>
              <div aria-hidden="true">
                <b style={{ width: `${(100 * b.perTeacher!) / max}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** Community-school teachers by band of grades, women and men drawn apart. */
function Teachers({ place, year }: { place: Place; year: SchoolYear }) {
  if (!year.teachers) return null;
  const bands = year.bands.filter((b) => b.teachers != null);
  const max = Math.max(1, ...bands.map((b) => b.teachers!));
  const { all, women } = year.teachers;
  /** Percent women, or null where CEHRD gives no women's figure. */
  const share = (b: Band) =>
    b.women == null || !b.teachers ? null : pct(b.women, b.teachers);
  const known = bands.filter((b) => share(b) != null);
  const [low, high] = [known[0], known.at(-1)];
  return (
    <ChartFrame
      title={`Teachers in community schools, ${year.label}`}
      finding={`${pct(women, all)}% are women${low && high && low !== high ? `: ${share(low)}% in ${low.name.toLowerCase()}, ${share(high)}% in ${high.name.toLowerCase()}` : ""}.`}
      accent={readerBlue}
      source={SOURCE}
      status="School census"
      about={TEACHER_ABOUT}
      table={
        <KitTable
          caption={`Teachers in community schools in ${place.name_en} by grade and sex, ${year.label}`}
          columns={[
            { label: "Grades" },
            { label: "Women", numeric: true },
            { label: "Men", numeric: true },
            { label: "All", numeric: true },
          ]}
          rows={[
            ...bands.map((b) => ({
              key: b.id,
              cells: [
                b.name,
                b.women == null ? "–" : formatNumber(b.women),
                b.women == null ? "–" : formatNumber(b.teachers! - b.women),
                formatNumber(b.teachers!),
              ],
            })),
            {
              key: "all",
              cells: [
                "Grades 1-12",
                formatNumber(women),
                formatNumber(all - women),
                formatNumber(all),
              ],
            },
          ]}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-two-key">
          <i /> Women <i /> Men
        </p>
        <ul className="dn-parts dn-two">
          {bands.map((b) => (
            <li key={b.id}>
              <span>{b.name}</span>
              <small>
                {share(b) == null ? "No figure by sex" : `${share(b)}% women`}
              </small>
              <strong>{formatNumber(b.teachers!)}</strong>
              <div aria-hidden="true">
                {b.women == null ? (
                  // One plain bar: the total is known, its split is not.
                  <b
                    style={{
                      width: `${(100 * b.teachers!) / max}%`,
                      background: "#c9d3dc",
                    }}
                  />
                ) : (
                  <>
                    <b style={{ width: `${(100 * b.women) / max}%` }} />
                    <b style={{ width: `${(100 * (b.teachers! - b.women)) / max}%` }} />
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** Schools in each place below this one, community and private apart. */
function Peers({
  title,
  rows,
  byId,
  focusId,
  measure = "students",
}: {
  title: string;
  rows: Row[];
  byId: Map<string, Place>;
  focusId?: string;
  /** What the bars count: students (the default) or schools. */
  measure?: "students" | "schools";
}) {
  const of = (r: Row) => r.schools.latest[measure];
  const sorted = [...rows].sort((a, b) => of(b).all - of(a).all);
  const max = Math.max(1, ...sorted.map((r) => of(r).all));
  const label = sorted[0]?.schools.latest.label ?? "";
  return (
    <ChartFrame
      title={`${title}, ${label}`}
      finding={`Most in ${nameOf(sorted[0].place)}, fewest in ${nameOf(sorted.at(-1)!.place)}.`}
      accent={readerBlue}
      source={SOURCE}
      status="School census"
      about={measure === "schools" ? SCHOOLS_ABOUT : ABOUT}
      table={
        <KitTable
          caption={`${title}, ${label}`}
          minWidth="min-w-[30rem]"
          columns={[
            { label: "Place" },
            { label: "Schools", numeric: true },
            { label: "Private schools", numeric: true },
            { label: "Students", numeric: true },
            { label: "In private schools", numeric: true },
          ]}
          rows={sorted.map((r) => {
            const y = r.schools.latest;
            return {
              key: r.place.place_id,
              cells: [
                nameOf(r.place),
                formatNumber(y.schools.all),
                formatNumber(y.schools.institutional),
                formatNumber(y.students.all),
                y.students.all
                  ? `${pct(y.students.institutional, y.students.all)}%`
                  : "–",
              ],
            };
          })}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-two-key">
          <i /> Community <i /> Private
        </p>
        <ul className="dn-parts dn-two">
          {sorted.map((r) => {
            const y = r.schools.latest;
            return (
              <li key={r.place.place_id}>
                <Link
                  href={hrefOf(r.place, byId)}
                  aria-current={r.place.place_id === focusId ? "page" : undefined}
                >
                  {nameOf(r.place)}
                </Link>
                <small>
                  {measure === "students"
                    ? `${formatNumber(y.schools.all)} schools`
                    : `${pct(y.schools.institutional, y.schools.all)}% private`}
                </small>
                <strong>{formatNumber(y[measure].all)}</strong>
                <div aria-hidden="true">
                  <b style={{ width: `${(100 * y[measure].community) / max}%` }} />
                  <b style={{ width: `${(100 * y[measure].institutional) / max}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** The place-page section. */
export async function PlaceSchools({
  place,
  ancestors,
}: {
  place: Place;
  ancestors: Place[];
}) {
  const [np, all, own] = await Promise.all([
    country(),
    places(),
    schoolsFor(place.place_id),
  ]);
  if (!np || !own) return null;
  const nepal = await schoolsFor(np.place_id);
  if (!nepal) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const local = LOCAL_TYPES.includes(place.place_type);
  const area = local ? ancestors[0] : place;
  const peers = await rowsOf(
    (await childrenOf(area.place_id)).filter((p) =>
      ["province", "district", ...LOCAL_TYPES].includes(p.place_type),
    ),
  );
  const { latest, previous } = own;

  return (
    <Section
      id="schools"
      title="Schools"
      preview={{
        text: `${formatNumber(latest.schools.all)} schools, ${formatNumber(latest.schools.institutional)} of them private, teaching ${formatNumber(latest.students.all)} students in grades 1 to 12 (${latest.label}).`,
      }}
      link={{ href: "/indicators/school-students/", label: "Schools across Nepal" }}
    >
      <Students place={place} year={latest} previous={previous} />
      <PerTeacher place={place} year={latest} nepal={nepal.latest} />
      {peers.length > 1 && (
        <Peers
          title={`Students by place, ${nameOf(area)}`}
          rows={peers}
          byId={byId}
          focusId={place.place_id}
        />
      )}
    </Section>
  );
}

export type SchoolsFocus =
  | "schools"
  | "school_students"
  | "community_school_teachers"
  | "community_school_students_per_teacher";

/**
 * The national view. The Education hub shows all of it; each indicator page
 * passes `focus` and gets its own figure, one chart and one map.
 */
export async function SchoolsTopicSection({
  title = "Schools",
  focus,
}: { title?: string; focus?: SchoolsFocus } = {}) {
  const [np, all, provs] = await Promise.all([country(), places(), provinces()]);
  if (!np) return null;
  const nepal = await schoolsFor(np.place_id);
  if (!nepal) return null;
  const districts = all.filter((p) => p.place_type === "district");
  const [provinceRows, districtRows, shapes] = await Promise.all([
    rowsOf(provs),
    rowsOf(districts),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districts, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const { latest, previous } = nepal;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const y = (r: Row) => r.schools.latest;

  type MapMetric = {
    id: string;
    label: string;
    unit: Unit;
    value: (r: Row) => number | null;
    /** How one value reads: "17.3%", "1,442 schools". */
    show: (v: number) => string;
    /** Says the range: each end's value, already shown, and its place. */
    finding: (lo: string, loPlace: string, hi: string, hiPlace: string) => string;
  };
  const MAPS: Record<string, MapMetric> = {
    private_school_share: {
      id: "private_school_share",
      label: "Students in private schools",
      unit: PERCENT,
      value: (r) =>
        y(r).students.all
          ? round1((100 * y(r).students.institutional) / y(r).students.all)
          : null,
      show: (v) => `${one(v)}%`,
      finding: (lo, lp, hi, hp) =>
        `Students in private schools: from ${lo} in ${lp} to ${hi} in ${hp}. Students are counted where they study.`,
    },
    schools: {
      id: "schools",
      label: "Schools",
      unit: COUNT,
      value: (r) => y(r).schools.all,
      show: (v) => `${formatNumber(v)} schools`,
      finding: (lo, lp, hi, hp) => `From ${lo} in ${lp} to ${hi} in ${hp}.`,
    },
    women_teachers: {
      id: "women_teachers",
      label: "Teachers who are women",
      unit: PERCENT,
      value: (r) =>
        y(r).teachers?.all
          ? round1((100 * y(r).teachers!.women) / y(r).teachers!.all)
          : null,
      show: (v) => `${one(v)}%`,
      finding: (lo, lp, hi, hp) =>
        `Women are ${lo} of community-school teachers in ${lp} and ${hi} in ${hp}.`,
    },
    students_per_teacher: {
      id: "students_per_teacher",
      label: "Per teacher, grades 1-5",
      unit: RATIO,
      value: (r) => {
        const v = y(r).bands[0].perTeacher;
        return v == null ? null : round1(v);
      },
      show: (v) => one(v),
      finding: (lo, lp, hi, hp) =>
        `Students per teacher in grades 1-5 of community schools: from ${lo} in ${lp} to ${hi} in ${hp}.`,
    },
  };
  const maps: MapMetric[] = {
    schools: [MAPS.schools],
    school_students: [MAPS.private_school_share],
    community_school_teachers: [MAPS.women_teachers],
    community_school_students_per_teacher: [MAPS.students_per_teacher],
    all: [MAPS.private_school_share, MAPS.students_per_teacher],
  }[focus ?? "all"];
  const lead = maps[0];
  const valued = districtRows
    .map((r) => ({ r, v: lead.value(r) }))
    .filter((d): d is { r: Row; v: number } => d.v != null)
    .sort((a, b) => a.v - b.v);
  const [low, high] = [valued[0], valued.at(-1)!];

  const sub = {
    schools: `${formatNumber(latest.schools.all)} schools in ${latest.label}, ${formatNumber(latest.schools.institutional)} of them private.`,
    school_students: `${formatNumber(latest.students.all)} students in grades 1 to 12 in ${latest.label}${previous ? `, against ${formatNumber(previous.students.all)} the year before` : ""}.`,
    community_school_teachers: latest.teachers
      ? `${formatNumber(latest.teachers.all)} teachers in community schools in ${latest.label}.`
      : "",
    community_school_students_per_teacher: `Students in community schools divided by their teachers, ${latest.label}.`,
    all: `${formatNumber(latest.schools.all)} schools and ${formatNumber(latest.students.all)} students in grades 1 to 12, ${latest.label}.${previous ? ` ${formatNumber(previous.students.all)} the year before.` : ""}`,
  }[focus ?? "all"];

  const charts = {
    schools: [
      <Peers
        key="p"
        title="Schools by province"
        rows={provinceRows}
        byId={byId}
        measure="schools"
      />,
    ],
    school_students: [
      <Students key="s" place={np} year={latest} previous={previous} />,
    ],
    community_school_teachers: [<Teachers key="t" place={np} year={latest} />],
    community_school_students_per_teacher: [
      <PerTeacher key="r" place={np} year={latest} nepal={latest} />,
    ],
    all: [
      <Students key="s" place={np} year={latest} previous={previous} />,
      <PerTeacher key="r" place={np} year={latest} nepal={latest} />,
      <Peers key="p" title="Students by province" rows={provinceRows} byId={byId} />,
    ],
  }[focus ?? "all"];

  return (
    <Section id="schools" title={title} sub={sub}>
      <div className="grid gap-16">
        {charts}
        {shapes && low && (
          <div>
            <h3 className="cf-title">
              {MAP_HEADING[focus ?? "all"]} by district, {latest.label}
            </h3>
            <p className="cf-finding">
              {lead.finding(
                lead.show(low.v),
                low.r.place.name_en,
                lead.show(high.v),
                high.r.place.name_en,
              )}
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={maps.map((m) => ({
                id: m.id,
                label: m.label,
                unit: m.unit,
                values: Object.fromEntries(
                  districtRows.flatMap((r) => {
                    const v = m.value(r);
                    return v == null ? [] : [[r.place.place_id, v]];
                  }),
                ),
              }))}
              rows={districts.map((d) => ({
                placeId: d.place_id,
                name: d.name_en,
                nameNe: d.name_ne,
                href: hrefOf(d, byId),
              }))}
              width={shapes.width}
              height={shapes.height}
              noun="districts"
              bins="quantile"
              source={`${SOURCE}, ${latest.label}`}
              styles={Object.fromEntries(
                maps.map((m) => [m.id, { accent: readerBlue, ramp: fiveShades }]),
              )}
            />
          </div>
        )}
      </div>
    </Section>
  );
}
