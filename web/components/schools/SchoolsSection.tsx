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
import { changeOf, schoolsFor, type SchoolYear, type Schools } from "@/lib/schools";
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
const PERCENT: Unit = {
  unit_id: "percent",
  unit_kind: "ratio",
  symbol: "%",
  name_en: "percent",
  currency_code: null,
  price_basis: null,
};
const RATIO: Unit = {
  unit_id: "ratio",
  unit_kind: "ratio",
  symbol: null,
  name_en: "students per teacher",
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

/** Schools in each place below this one, community and private apart. */
function Peers({
  title,
  rows,
  byId,
  focusId,
}: {
  title: string;
  rows: Row[];
  byId: Map<string, Place>;
  focusId?: string;
}) {
  const sorted = [...rows].sort(
    (a, b) => b.schools.latest.students.all - a.schools.latest.students.all,
  );
  const max = Math.max(1, ...sorted.map((r) => r.schools.latest.students.all));
  const label = sorted[0]?.schools.latest.label ?? "";
  return (
    <ChartFrame
      title={`${title}, ${label}`}
      finding={`Most in ${nameOf(sorted[0].place)}, fewest in ${nameOf(sorted.at(-1)!.place)}.`}
      accent={readerBlue}
      source={SOURCE}
      status="School census"
      about={ABOUT}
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
                <small>{formatNumber(y.schools.all)} schools</small>
                <strong>{formatNumber(y.students.all)}</strong>
                <div aria-hidden="true">
                  <b style={{ width: `${(100 * y.students.community) / max}%` }} />
                  <b style={{ width: `${(100 * y.students.institutional) / max}%` }} />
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

/** The national view, shared by the Education hub and the indicator pages. */
export async function SchoolsTopicSection({
  title = "Schools",
}: { title?: string } = {}) {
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
  const privateShare = (r: Row) =>
    Math.round(
      (1000 * r.schools.latest.students.institutional) / r.schools.latest.students.all,
    ) / 10;
  const ranked = [...districtRows].sort((a, b) => privateShare(b) - privateShare(a));

  return (
    <Section
      id="schools"
      title={title}
      sub={`${formatNumber(latest.schools.all)} schools and ${formatNumber(latest.students.all)} students in grades 1 to 12, ${latest.label}.${previous ? ` ${formatNumber(previous.students.all)} the year before.` : ""}`}
    >
      <div className="grid gap-16">
        <Students place={np} year={latest} previous={previous} />
        <PerTeacher place={np} year={latest} nepal={latest} />
        <Peers title="Students by province" rows={provinceRows} byId={byId} />
        {shapes && (
          <div>
            <h3 className="cf-title">Schools by district, {latest.label}</h3>
            <p className="cf-finding">
              Students in private schools: from {one(privateShare(ranked.at(-1)!))}% in{" "}
              {ranked.at(-1)!.place.name_en} to {one(privateShare(ranked[0]))}% in{" "}
              {ranked[0].place.name_en}. Students are counted where they study.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "private_school_share",
                  label: "Students in private schools",
                  unit: PERCENT,
                  values: Object.fromEntries(
                    districtRows.map((r) => [r.place.place_id, privateShare(r)]),
                  ),
                },
                {
                  id: "students_per_teacher",
                  label: "Per teacher, grades 1-5",
                  unit: RATIO,
                  values: Object.fromEntries(
                    districtRows
                      .filter((r) => r.schools.latest.bands[0].perTeacher != null)
                      .map((r) => [
                        r.place.place_id,
                        Math.round(r.schools.latest.bands[0].perTeacher! * 10) / 10,
                      ]),
                  ),
                },
              ]}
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
              styles={{
                private_school_share: { accent: readerBlue, ramp: fiveShades },
                students_per_teacher: { accent: readerBlue, ramp: fiveShades },
              }}
            />
          </div>
        )}
      </div>
    </Section>
  );
}
