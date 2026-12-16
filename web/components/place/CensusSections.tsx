import type { Place } from "@/lib/data";
import type { BySex, EditorialPlace } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import {
  ACTIVITY_GROUPS,
  bySexRows,
  EDUCATION_GROUPS,
  groupParts,
  NOT_DISABLED,
  pct,
  topParts,
} from "@/lib/census";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PartsBar } from "@/components/kit/PartsBar";
import { Section } from "@/components/kit/Section";
import { topicColor, topicRamp } from "@/components/kit/topic";

/*
  The census household and person tables on a place page: disability,
  educational attainment, household amenities and usual economic activity.

  English only for now. The Nepali edition leaves these out until their
  headings and NSO's category names have drafted, reviewed Nepali forms
  (ADR-0012): a section half in English would be worse than its absence.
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

const csvBySex = (filename: string, d: BySex) => ({
  filename,
  header: ["category", "all", "female", "male"],
  rows: d.all.slices.map((s) => [
    s.label,
    s.value,
    d.female.slices.find((x) => x.id === s.id)?.value ?? null,
    d.male.slices.find((x) => x.id === s.id)?.value ?? null,
  ]),
});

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
      accent={topicColor("population")}
      source={SOURCE}
      status={when(period)}
      about={`Shares are of people with a disability, not of everyone: against the whole population every type is a sliver under 1%. "Multiple disability" is its own type, so each person is counted once.`}
      csv={csvBySex(`disability-${place.slug}`, disability)}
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
        ramp={topicRamp("population")}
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
      accent={topicColor("education")}
      source={SOURCE}
      status={when(period)}
      about={`Population aged 5 and over. Shares are of the ${formatNumber(g.total)} people with a stated level; a further ${formatNumber(g.excluded)} (${pct(g.excluded, educationLevels.all.total)}) report another level, no formal level, or none stated. NSO's table totals ${formatNumber(educationLevels.all.total)}, close to but not the literate population. Every level, by sex, is in the table.`}
      csv={csvBySex(`education-level-${place.slug}`, educationLevels)}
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
        ramp={topicRamp("education")}
      />
    </ChartFrame>
  );
}

/** How households get water, cook, light their homes and use a toilet. */
export function HouseholdsSection({
  place,
  amenities,
  absentAbroad,
  period,
}: {
  place: Place;
  amenities: EditorialPlace["amenities"];
  absentAbroad: EditorialPlace["absentAbroad"];
  period: string;
}) {
  if (amenities.length === 0) return null;
  return (
    <Section
      id="households"
      title="Households"
      sub={`Every private household, split by the census's own categories. Institutions such as barracks and hostels are not included.${
        absentAbroad
          ? ` Households here also reported ${formatNumber(absentAbroad.value)} members living abroad, who are not counted in the population.`
          : ""
      }`}
      link={{ href: "/topics/infrastructure/", label: "Infrastructure nationally" }}
    >
      <div className="grid gap-x-12 gap-y-14 md:grid-cols-2">
        {amenities.map((a) => {
          const top = [...a.data.slices].sort((x, y) => y.value - x.value)[0];
          return (
            <ChartFrame
              key={a.id}
              title={a.title}
              finding={
                top ? `${top.label}: ${pct(top.value, a.data.total)}.` : undefined
              }
              accent={topicColor("infrastructure")}
              source={SOURCE}
              status={when(period)}
              csv={{
                filename: `${a.id}-${place.slug}`,
                header: ["category", "households"],
                rows: a.data.slices.map((s) => [s.label, s.value]),
              }}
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
                parts={topParts(a.data.slices, 3)}
                total={a.data.total}
                ramp={topicRamp("infrastructure")}
              />
            </ChartFrame>
          );
        })}
      </div>
    </Section>
  );
}

/** What people aged 10 and over usually did, women and men. */
export function WorkSection({
  place,
  economicActivity,
  period,
}: {
  place: Place;
  economicActivity: BySex;
  period: string;
}) {
  const female = groupParts(economicActivity.female, ACTIVITY_GROUPS);
  const male = groupParts(economicActivity.male, ACTIVITY_GROUPS);
  const all = groupParts(economicActivity.all, ACTIVITY_GROUPS);
  if (all.total <= 0) return null;
  return (
    <Section
      id="work"
      title="Work"
      sub={`What people aged 10 and over usually did in the twelve months before the census. This is the census's own measure, not the labour-force survey's unemployment rate, and no rate is derived from it here.`}
      link={{ href: "/topics/labour/", label: "Labour nationally" }}
    >
      <div className="max-w-3xl">
        <ChartFrame
          title="Usual economic activity, women and men"
          finding={`Of ${formatNumber(economicActivity.all.total)} people aged 10 and over, ${pct(all.parts[0].value, economicActivity.all.total)} were usually employed: ${pct(female.parts[0].value, economicActivity.female.total)} of women and ${pct(male.parts[0].value, economicActivity.male.total)} of men.`}
          accent={topicColor("labour")}
          source={SOURCE}
          status={when(period)}
          about={`"Usually active" means working or seeking work for six months or more; the employed and unemployed together are the usually active. NSO publishes women and men; all is their sum.`}
          csv={csvBySex(`economic-activity-${place.slug}`, economicActivity)}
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
                  ramp={topicRamp("labour")}
                />
              </div>
            ))}
          </div>
        </ChartFrame>
      </div>
    </Section>
  );
}
