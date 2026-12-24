import {
  numericAt,
  observations,
  type CompositionData,
  type FacilityData,
  type Place,
} from "@/lib/data";
import type { BySex, EditorialPlace } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import {
  abroadBySex,
  ATTENDANCE_GROUPS,
  ACTIVITY_GROUPS,
  BIRTH_GROUPS,
  bySexRows,
  EDUCATION_GROUPS,
  groupParts,
  MARITAL_GROUPS,
  NOT_DISABLED,
  pct,
  PROPERTY_GROUPS,
  SIZE_GROUPS,
  STATUS_GROUPS,
  topParts,
} from "@/lib/census";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PartsBar } from "@/components/kit/PartsBar";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";

/*
  The census household and person tables on a place page: disability,
  educational attainment, household amenities and usual economic activity.
*/

const SOURCE = "National Statistics Office";
const when = (period: string) => `${period} census`;

function bySexTable(caption: string, first: string, d: BySex) {
  return (
    <KitTable
      caption={caption}
      columns={[
        { label: first },
        { label: "All", numeric: true },
        { label: "Female", numeric: true },
        { label: "Male", numeric: true },
      ]}
      rows={bySexRows(d).map((r) => ({ key: r[0], cells: r }))}
    />
  );
}

/** People with a disability, by type: a part of the population section. */
export function DisabilityFrame({
  place,
  disability,
  period,
}: {
  place: Place;
  disability: BySex;
  period: string;
}) {
  const slices = disability.all.slices.filter((s) => !NOT_DISABLED.has(s.id));
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return null;
  return (
    <ChartFrame
      title="People with a disability, by type"
      finding={`${formatNumber(total)} people (${pct(total, disability.all.total)}) reported a disability.`}
      accent={readerBlue}
      source={SOURCE}
      status={when(period)}
      about={`Shares are of people with a disability, not of everyone: against the whole population every type is a sliver under 1%. "Multiple disability" is its own type, so each person is counted once.`}
      table={bySexTable(
        `Population by type of disability and sex, ${place.name_en}, ${period}`,
        "Type",
        disability,
      )}
    >
      <PartsBar
        label="People with a disability, by type"
        parts={topParts(slices, 3)}
        total={total}
        ramp={fiveShades}
      />
    </ChartFrame>
  );
}

const shareOf = (d: CompositionData, ids: string[]) =>
  pct(
    d.slices.filter((s) => ids.includes(s.id)).reduce((sum, s) => sum + s.value, 0),
    d.total,
  );

/** Marital status at ages 10 and over: a part of the population section. */
export function MaritalFrame({
  place,
  marital,
  period,
}: {
  place: Place;
  marital: BySex;
  period: string;
}) {
  const { all, female, male } = marital;
  if (all.total <= 0 || female.total <= 0 || male.total <= 0) return null;
  return (
    <ChartFrame
      title="Marital status, ages 10 and over"
      finding={`${shareOf(female, ["married"])} of women and ${shareOf(male, ["married"])} of men were married. ${shareOf(female, ["widowed"])} of women were widowed, against ${shareOf(male, ["widowed"])} of men.`}
      accent={readerBlue}
      source={SOURCE}
      status={when(period)}
      about={`Shares are of all ${formatNumber(all.total)} people aged 10 and over. Married includes people living together as married. Every status, by sex, is in the table.`}
      table={bySexTable(
        `Population aged 10 and over by marital status and sex, ${place.name_en}, ${period}`,
        "Marital status",
        marital,
      )}
    >
      <PartsBar
        label="People aged 10 and over, by marital status"
        parts={groupParts(all, MARITAL_GROUPS).parts}
        total={all.total}
        ramp={fiveShades}
      />
    </ChartFrame>
  );
}

/** Whether young children's births are registered: part of population. */
export function BirthRegistrationFrame({
  place,
  registration,
  period,
}: {
  place: Place;
  registration: BySex;
  period: string;
}) {
  const { all, female, male } = registration;
  if (all.total <= 0 || female.total <= 0 || male.total <= 0) return null;
  return (
    <ChartFrame
      title="Birth registration, children aged 0 to 5"
      finding={`${shareOf(all, ["registered"])} of children had their birth registered: ${shareOf(female, ["registered"])} of girls and ${shareOf(male, ["registered"])} of boys.`}
      accent={readerBlue}
      source={SOURCE}
      status={when(period)}
      about={`Shares are of all ${formatNumber(all.total)} children aged 0 to 5, as their household reported it at the census.`}
      table={bySexTable(
        `Children aged 0 to 5 by birth registration and sex, ${place.name_en}, ${period}`,
        "Birth registration",
        registration,
      )}
    >
      <PartsBar
        label="Children aged 0 to 5, by birth registration"
        parts={groupParts(all, BIRTH_GROUPS).parts}
        total={all.total}
        ramp={fiveShades}
      />
    </ChartFrame>
  );
}

/** Highest level of education completed: a part of the education section. */
export function AttainmentFrame({
  place,
  educationLevels,
  period,
}: {
  place: Place;
  educationLevels: BySex;
  period: string;
}) {
  const g = groupParts(educationLevels.all, EDUCATION_GROUPS);
  if (g.total <= 0) return null;
  return (
    <ChartFrame
      title="Highest level of education completed"
      finding={`${pct(g.parts[3].value, g.total)} of people with a stated level are graduates or above.`}
      accent={readerBlue}
      source={SOURCE}
      status={when(period)}
      about={`Population aged 5 and over. Shares are of the ${formatNumber(g.total)} people with a stated level; a further ${formatNumber(g.excluded)} (${pct(g.excluded, educationLevels.all.total)}) report another level, no formal level, or none stated. NSO's table totals ${formatNumber(educationLevels.all.total)}, close to but not the literate population. Every level, by sex, is in the table.`}
      table={bySexTable(
        `Population aged 5 and over by educational attainment and sex, ${place.name_en}, ${period}`,
        "Level completed",
        educationLevels,
      )}
    >
      <PartsBar
        label="Highest level of education completed"
        parts={g.parts}
        total={g.total}
        ramp={fiveShades}
      />
    </ChartFrame>
  );
}

/** Children in and out of school: a part of the education section. */
export function AttendanceFrame({
  place,
  attendance,
  period,
}: {
  place: Place;
  attendance: BySex;
  period: string;
}) {
  const share = (d: CompositionData) => pct(groupParts(d, SCHOOL).total, d.total);
  const { all, female, male } = attendance;
  if (all.total <= 0) return null;
  const { parts, excluded } = groupParts(all, ATTENDANCE_GROUPS);
  return (
    <ChartFrame
      title="Children in school, ages 5 to 14"
      finding={`${share(female)} of girls and ${share(male)} of boys were attending.`}
      accent={readerBlue}
      source={SOURCE}
      status={when(period)}
      about={`Shares are of all ${formatNumber(all.total)} children aged 5 to 14. Attending includes early childhood classes.${excluded > 0 ? ` ${formatNumber(excluded)} gave no answer and are in the table.` : ""} Older ages are not shown: from 15, NSO's table leaves out everyone who has passed the SLC/SEE.`}
      table={bySexTable(
        `Children aged 5 to 14 by school attendance and sex, ${place.name_en}, ${period}`,
        "School attendance",
        attendance,
      )}
    >
      <PartsBar
        label="Children aged 5 to 14, by school attendance"
        parts={parts}
        total={all.total}
        ramp={fiveShades}
      />
    </ChartFrame>
  );
}

const SCHOOL = ATTENDANCE_GROUPS.slice(0, 1);

/** One facility's ownership, as a labelled share-of-households bar. */
function FacilityBars({ facilities }: { facilities: FacilityData }) {
  const share = (v: number) => (v / facilities.total) * 100;
  return (
    <div
      role="img"
      aria-label={`Share of households owning each amenity or asset, from ${
        facilities.items[0]?.label
      } to ${facilities.items.at(-1)?.label}. Every value is in the table.`}
    >
      <ul className="m-0 list-none space-y-2 p-0">
        {facilities.items.map((f) => (
          <li
            key={f.id}
            className="grid grid-cols-[9.5rem_1fr_auto] items-center gap-3"
          >
            <span className="text-ink-soft truncate text-[12px]" title={f.label}>
              {f.label}
            </span>
            <span className="bg-surface-sunken block h-2.5 overflow-hidden">
              <span
                className="block h-full"
                style={{
                  width: `${share(f.value).toFixed(2)}%`,
                  minWidth: f.value > 0 ? 2 : 0,
                  background: readerBlue,
                }}
              />
            </span>
            <span className="pk-share tabular">{pct(f.value, facilities.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How households live: housing, utilities, size and what they own. */
export function HouseholdsSection({
  place,
  amenities,
  householdSize,
  facilities,
  period,
}: {
  place: Place;
  amenities: EditorialPlace["amenities"];
  householdSize: CompositionData | null;
  facilities: FacilityData | null;
  period: string;
}) {
  if (amenities.length === 0) return null;
  const water = amenities.find((a) => a.indicatorId === "households_by_drinking_water");
  const piped = water?.data.slices.find((s) => s.id === "tap_piped_in_premises");
  const sizeGroups = householdSize ? groupParts(householdSize, SIZE_GROUPS) : null;
  return (
    <Section
      id="households"
      preview={{
        text:
          water && piped && water.data.total
            ? `${pct(piped.value, water.data.total)} of private households had piped water on the premises in ${period}.`
            : `Water, lighting, cooking fuel and sanitation in the ${period} census.`,
      }}
      title="Households"
      sub={`Housing and amenities cover private households only.`}
      link={{ href: "/topics/infrastructure/", label: "Infrastructure nationally" }}
      restClassName="profile-rest profile-grid"
    >
      {householdSize && sizeGroups && sizeGroups.total > 0 && (
        <ChartFrame
          title="Household size"
          finding={`${pct(sizeGroups.parts[1].value, sizeGroups.total)} of households have 3 or 4 members.`}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={
            place.place_type === "country" ||
            place.place_type === "province" ||
            place.place_type === "district"
              ? "Household size counts each institution as one household."
              : undefined
          }
          table={
            <KitTable
              caption={`Households by number of members, ${place.name_en}, ${period}`}
              columns={[
                { label: "Members" },
                { label: "Households", numeric: true },
                { label: "Share", numeric: true },
              ]}
              rows={householdSize.slices.map((s) => ({
                key: s.id,
                cells: [
                  s.label,
                  formatNumber(s.value),
                  pct(s.value, householdSize.total),
                ],
              }))}
            />
          }
        >
          <PartsBar
            label={`Household size, ${formatNumber(sizeGroups.total)} households`}
            parts={sizeGroups.parts}
            total={sizeGroups.total}
            ramp={fiveShades}
          />
        </ChartFrame>
      )}
      {amenities.map((a) => {
        const top = [...a.data.slices].sort((x, y) => y.value - x.value)[0];
        const women =
          a.id === "property" ? groupParts(a.data, PROPERTY_GROUPS) : undefined;
        const owned = women?.parts.slice(0, 3).reduce((sum, p) => sum + p.value, 0);
        return (
          <ChartFrame
            key={a.id}
            title={a.title}
            finding={
              owned !== undefined
                ? `In ${pct(owned, a.data.total)} of private households, a woman owned the house, land or both.`
                : top
                  ? `${top.label}: ${pct(top.value, a.data.total)}.`
                  : undefined
            }
            accent={readerBlue}
            source={SOURCE}
            status={when(period)}
            table={
              <KitTable
                caption={`Private households by ${a.title.toLowerCase()}, ${place.name_en}, ${period}`}
                columns={[
                  { label: "Category" },
                  { label: "Households", numeric: true },
                  { label: "Share", numeric: true },
                ]}
                rows={a.data.slices.map((s) => ({
                  key: s.id,
                  cells: [s.label, formatNumber(s.value), pct(s.value, a.data.total)],
                }))}
              />
            }
          >
            <PartsBar
              label={`${a.title}, ${formatNumber(a.data.total)} private households`}
              parts={women?.parts ?? topParts(a.data.slices, 3)}
              total={a.data.total}
              ramp={fiveShades}
            />
          </ChartFrame>
        );
      })}
      {facilities && (
        <ChartFrame
          title="Amenities and assets owned"
          finding={`${pct(facilities.atLeastOne, facilities.total)} of private households reported at least one item.`}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={`Households can report multiple items, so the bars can add up to more than 100%.`}
          table={
            <KitTable
              caption={`Households owning each amenity or asset, ${place.name_en}, ${period}`}
              columns={[
                { label: "Amenity or asset" },
                { label: "Households", numeric: true },
                { label: "Share", numeric: true },
              ]}
              rows={[
                ...facilities.items.map((f) => ({
                  key: f.id,
                  cells: [
                    f.label,
                    formatNumber(f.value),
                    pct(f.value, facilities.total),
                  ],
                })),
                {
                  key: "none",
                  cells: [
                    "None of these",
                    formatNumber(facilities.none),
                    pct(facilities.none, facilities.total),
                  ],
                },
              ]}
            />
          }
        >
          <FacilityBars facilities={facilities} />
        </ChartFrame>
      )}
    </Section>
  );
}

/** Household members living abroad: where they are and why they left. */
export async function AbroadSection({
  place,
  absentAbroad,
  absentByCountry,
  absentByReason,
  period,
}: {
  place: Place;
  absentAbroad: EditorialPlace["absentAbroad"];
  absentByCountry: BySex | null;
  absentByReason: BySex | null;
  period: string;
}) {
  if (!absentAbroad && !absentByCountry && !absentByReason) return null;
  const id = "absent_population_abroad";
  const counts =
    absentAbroad &&
    abroadBySex(
      numericAt(await observations(), place.place_id, id),
      absentAbroad.period,
      absentAbroad.value,
    );
  return (
    <Section
      id="abroad"
      preview={{
        text: absentAbroad
          ? `Households reported ${formatNumber(absentAbroad.value)} members living abroad in ${absentAbroad.period}.`
          : `Where household members lived abroad and why in ${period}.`,
      }}
      title="Members abroad"
      sub="As households reported. Misses households that all moved abroad."
      link={{
        href: "/indicators/absent-population-abroad/",
        label: "See all districts",
      }}
      restClassName="profile-rest profile-grid"
    >
      {counts && absentAbroad && (
        <ChartFrame
          title="Household members living abroad, by sex"
          source={SOURCE}
          status={when(absentAbroad.period)}
          accent={readerBlue}
          finding={`${pct(counts[0].value, absentAbroad.value)} were female, ${pct(counts[1].value, absentAbroad.value)} male.`}
          table={
            <KitTable
              caption={`Household members abroad, ${place.name_en}, ${absentAbroad.period}`}
              columns={[
                { label: "Sex" },
                { label: "People", numeric: true },
                { label: "Share", numeric: true },
              ]}
              rows={counts.map((row) => ({
                key: row.label,
                cells: [
                  row.label,
                  formatNumber(row.value),
                  pct(row.value, absentAbroad.value),
                ],
              }))}
            />
          }
        >
          <ol className="value-bars">
            {counts.map((row, i) => (
              <li key={row.label}>
                <span>{row.label}</span>
                <strong>{formatNumber(row.value)}</strong>
                <div aria-hidden="true">
                  <span
                    style={{
                      background: i ? "var(--color-men)" : "var(--color-women)",
                      width: pct(row.value, absentAbroad.value),
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </ChartFrame>
      )}
      {absentByCountry && absentByCountry.all.total > 0 && (
        <ChartFrame
          title="Where they are"
          finding={(() => {
            const top = [...absentByCountry.all.slices].sort(
              (x, y) => y.value - x.value,
            )[0];
            return top
              ? `${top.label}: ${pct(top.value, absentByCountry.all.total)}.`
              : undefined;
          })()}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          table={bySexTable(
            `Absent population abroad by destination and sex, ${place.name_en}, ${period}`,
            "Destination",
            absentByCountry,
          )}
        >
          <PartsBar
            label={`Absent members by destination, ${formatNumber(absentByCountry.all.total)} people`}
            parts={topParts(absentByCountry.all.slices, 3)}
            total={absentByCountry.all.total}
            ramp={fiveShades}
          />
        </ChartFrame>
      )}
      {absentByReason && absentByReason.all.total > 0 && (
        <ChartFrame
          title="Why they left"
          finding={(() => {
            const top = [...absentByReason.all.slices].sort(
              (x, y) => y.value - x.value,
            )[0];
            return top
              ? `${top.label}: ${pct(top.value, absentByReason.all.total)}.`
              : undefined;
          })()}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={`The reason the household gave for the absence, in the census's own categories. Every reason, by sex, is in the table.`}
          table={bySexTable(
            `Absent population abroad by reason and sex, ${place.name_en}, ${period}`,
            "Reason",
            absentByReason,
          )}
        >
          <PartsBar
            label={`Absent members by reason, ${formatNumber(absentByReason.all.total)} people`}
            parts={topParts(absentByReason.all.slices, 3)}
            total={absentByReason.all.total}
            ramp={fiveShades}
          />
        </ChartFrame>
      )}
    </Section>
  );
}

const WORKED =
  "Covers everyone aged 10 and over who did any economic work in the year before the census, including seasonal work. It is a larger group than the usually employed above, who worked for six months or more.";

/** What people aged 10 and over usually did, and the work they did. */
export function WorkSection({
  place,
  economicActivity,
  industry,
  employmentStatus,
  occupation,
  period,
}: {
  place: Place;
  economicActivity: BySex;
  industry: BySex | null;
  employmentStatus: BySex | null;
  occupation: BySex | null;
  period: string;
}) {
  const female = groupParts(economicActivity.female, ACTIVITY_GROUPS);
  const male = groupParts(economicActivity.male, ACTIVITY_GROUPS);
  const all = groupParts(economicActivity.all, ACTIVITY_GROUPS);
  if (all.total <= 0) return null;
  const top = industry && [...industry.all.slices].sort((x, y) => y.value - x.value)[0];
  const topJob =
    occupation &&
    [...occupation.all.slices]
      .filter((s) => s.id !== "not_stated")
      .sort((x, y) => y.value - x.value)[0];
  const share = (d: CompositionData, id: string) =>
    pct(d.slices.find((s) => s.id === id)?.value ?? 0, d.total);
  return (
    <Section
      id="work"
      preview={{
        text: `${pct(all.parts[0].value, economicActivity.all.total)} of people aged 10 and over were usually employed in ${period}.`,
      }}
      title="Work"
      sub="Ages 10 and over, in the year before the census."
      link={{ href: "/topics/labour/", label: "Labour nationally" }}
      restClassName="profile-rest profile-grid"
    >
      <div className="max-w-3xl">
        <ChartFrame
          title="Usual economic activity, women and men"
          finding={`${pct(female.parts[0].value, economicActivity.female.total)} of women and ${pct(male.parts[0].value, economicActivity.male.total)} of men were usually employed.`}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={`"Usually active" means working or seeking work for six months or more; the employed and unemployed together are the usually active. NSO publishes women and men; all is their sum.`}
          table={bySexTable(
            `Population aged 10 and over by usual economic activity and sex, ${place.name_en}, ${period}`,
            "Usual activity",
            economicActivity,
          )}
        >
          <div className="space-y-6">
            {(
              [
                ["Women", female, economicActivity.female.total],
                ["Men", male, economicActivity.male.total],
              ] as const
            ).map(([label, g, total]) => (
              <div key={label}>
                <p className="text-ink mb-2 text-[13px] font-semibold">
                  {label}
                  <span className="text-ink-faint ml-2 font-normal">
                    {formatNumber(total)}
                    {g.excluded > 0 &&
                      `, ${formatNumber(g.excluded)} with activity not stated`}
                  </span>
                </p>
                <PartsBar
                  label={`${label} aged 10 and over, by usual activity`}
                  parts={g.parts}
                  total={total}
                  ramp={fiveShades}
                />
              </div>
            ))}
          </div>
        </ChartFrame>
      </div>
      {industry && top && (
        <ChartFrame
          title="Work by industry"
          finding={`${top.label}: ${share(industry.female, top.id)} of working women, ${share(industry.male, top.id)} of working men.`}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={WORKED}
          table={bySexTable(
            `People who worked, by industry and sex, ${place.name_en}, ${period}`,
            "Industry",
            industry,
          )}
        >
          <PartsBar
            label={`Work by industry, ${formatNumber(industry.all.total)} people`}
            parts={topParts(industry.all.slices, 3)}
            total={industry.all.total}
            ramp={fiveShades}
          />
        </ChartFrame>
      )}
      {occupation && topJob && occupation.all.total > 0 && (
        <ChartFrame
          title="Work by occupation"
          finding={`${topJob.label}: ${share(occupation.female, topJob.id)} of working women, ${share(occupation.male, topJob.id)} of working men.`}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={`${WORKED} Occupations are the ten major groups of the international classification (ISCO). Skilled farm workers run their own farms; elementary occupations include farm and other labourers.`}
          table={bySexTable(
            `People who worked, by occupation and sex, ${place.name_en}, ${period}`,
            "Occupation",
            occupation,
          )}
        >
          <PartsBar
            label={`Work by occupation, ${formatNumber(occupation.all.total)} people`}
            parts={topParts(occupation.all.slices, 3)}
            total={occupation.all.total}
            ramp={fiveShades}
          />
        </ChartFrame>
      )}
      {employmentStatus && (
        <ChartFrame
          title="Employment status"
          finding={`Employees: ${share(employmentStatus.female, "employee")} of working women, ${share(employmentStatus.male, "employee")} of working men.`}
          accent={readerBlue}
          source={SOURCE}
          status={when(period)}
          about={`${WORKED} Own-account workers work for themselves without hiring regular employees.`}
          table={bySexTable(
            `People who worked, by employment status and sex, ${place.name_en}, ${period}`,
            "Status",
            employmentStatus,
          )}
        >
          <PartsBar
            label={`Employment status, ${formatNumber(employmentStatus.all.total)} people`}
            parts={groupParts(employmentStatus.all, STATUS_GROUPS).parts}
            total={employmentStatus.all.total}
            ramp={fiveShades}
          />
        </ChartFrame>
      )}
    </Section>
  );
}
