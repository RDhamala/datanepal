import {
  numericAt,
  observations,
  type CompositionData,
  type FacilityData,
  type Place,
} from "@/lib/data";
import type { BySex, EditorialPlace } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { exportLevelOf, getDataFor } from "@/lib/exports";
import {
  abroadBySex,
  ACTIVITY_GROUPS,
  bySexRows,
  EDUCATION_GROUPS,
  groupParts,
  NOT_DISABLED,
  pct,
  SIZE_GROUPS,
  topParts,
} from "@/lib/census";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PartsBar } from "@/components/kit/PartsBar";
import { Section } from "@/components/kit/Section";
import { topicColor, topicRamp } from "@/components/kit/topic";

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

/** The catalogue selection for one of these tables at the place's level. */
function breakdownLink(place: Place, indicatorId: string) {
  const level = exportLevelOf(place.place_type);
  return level ? getDataFor(indicatorId, level, { breakdown: true }) : null;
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
      getData={breakdownLink(place, "population_by_disability")}
      finding={`${formatNumber(total)} people (${pct(total, disability.all.total)}) reported a disability.`}
      accent={topicColor("population")}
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
      getData={breakdownLink(place, "population_by_education_level")}
      finding={`${pct(g.parts[3].value, g.total)} of people with a stated level are graduates or above.`}
      accent={topicColor("education")}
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
        ramp={topicRamp("education")}
      />
    </ChartFrame>
  );
}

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
                  background: topicColor("infrastructure"),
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
        topic: "infrastructure",
        text:
          water && piped && water.data.total
            ? `${pct(piped.value, water.data.total)} of private households had piped water on the premises in ${period}.`
            : `Water, lighting, cooking fuel and sanitation in the ${period} census.`,
      }}
      title="Households"
      sub={`Every private household, split by the census's own categories. Institutions such as barracks and hostels are not included.`}
      link={{ href: "/topics/infrastructure/", label: "Infrastructure nationally" }}
    >
      <div className="grid gap-x-12 gap-y-14 md:grid-cols-2">
        {householdSize && sizeGroups && sizeGroups.total > 0 && (
          <ChartFrame
            title="Household size"
            getData={breakdownLink(place, "households_by_size")}
            finding={`${pct(sizeGroups.parts[1].value, sizeGroups.total)} of households have 3 or 4 members.`}
            accent={topicColor("population")}
            source={SOURCE}
            status={when(period)}
            about={
              place.place_type === "country" ||
              place.place_type === "province" ||
              place.place_type === "district"
                ? "Here the census counts each institution as one household, so the total is slightly above the private-household count the other charts use. Every size band's exact count is in the table."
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
              ramp={topicRamp("population")}
            />
          </ChartFrame>
        )}
        {amenities.map((a) => {
          const top = [...a.data.slices].sort((x, y) => y.value - x.value)[0];
          return (
            <ChartFrame
              key={a.id}
              title={a.title}
              getData={breakdownLink(place, a.indicatorId)}
              finding={
                top ? `${top.label}: ${pct(top.value, a.data.total)}.` : undefined
              }
              accent={topicColor("infrastructure")}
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
                parts={topParts(a.data.slices, 3)}
                total={a.data.total}
                ramp={topicRamp("infrastructure")}
              />
            </ChartFrame>
          );
        })}
        {facilities && (
          <ChartFrame
            title="Amenities and assets owned"
            getData={breakdownLink(place, "households_by_facility")}
            finding={`${pct(facilities.atLeastOne, facilities.total)} of households own at least one of the listed amenities; ${formatNumber(facilities.none)} own none.`}
            accent={topicColor("infrastructure")}
            source={SOURCE}
            status={when(period)}
            about={`Households were asked about each amenity separately, so a household owning several is under each of them and the bars do not sum to 100%. "Mobile phone (ordinary)" and "(smart)" are the census's own split.`}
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
      </div>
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
        topic: "labour",
        text: absentAbroad
          ? `Households reported ${formatNumber(absentAbroad.value)} members living abroad in ${absentAbroad.period}.`
          : `Where household members lived abroad and why in ${period}.`,
      }}
      title="Members abroad"
      sub="The census counted people living abroad who were reported by a household here. It misses households where everyone moved abroad."
      link={{
        href: "/indicators/absent-population-abroad/",
        label: "See all districts",
      }}
    >
      <div className="grid gap-x-12 gap-y-14 md:grid-cols-2">
        {counts && absentAbroad && (
          <ChartFrame
            title="Household members living abroad, by sex"
            source={SOURCE}
            status={when(absentAbroad.period)}
            getData={breakdownLink(place, id)}
            accent={topicColor("labour")}
            finding={`Of ${formatNumber(absentAbroad.value)} members reported abroad, ${pct(counts[0].value, absentAbroad.value)} were female and ${pct(counts[1].value, absentAbroad.value)} were male.`}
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
                        background: i
                          ? "var(--color-series-2)"
                          : "var(--color-series-1)",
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
            getData={breakdownLink(place, "absent_population_by_country")}
            finding={(() => {
              const top = [...absentByCountry.all.slices].sort(
                (x, y) => y.value - x.value,
              )[0];
              return top
                ? `${top.label}: ${pct(top.value, absentByCountry.all.total)}.`
                : undefined;
            })()}
            accent={topicColor("labour")}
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
              ramp={topicRamp("labour")}
            />
          </ChartFrame>
        )}
        {absentByReason && absentByReason.all.total > 0 && (
          <ChartFrame
            title="Why they left"
            getData={breakdownLink(place, "absent_population_by_reason")}
            finding={(() => {
              const top = [...absentByReason.all.slices].sort(
                (x, y) => y.value - x.value,
              )[0];
              return top
                ? `${top.label}: ${pct(top.value, absentByReason.all.total)}.`
                : undefined;
            })()}
            accent={topicColor("labour")}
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
              ramp={topicRamp("labour")}
            />
          </ChartFrame>
        )}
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
      preview={{
        topic: "labour",
        text: `${pct(all.parts[0].value, economicActivity.all.total)} of people aged 10 and over were usually employed in ${period}.`,
      }}
      title="Work"
      sub={`What people aged 10 and over usually did in the twelve months before the census. This is the census's own measure, not the labour-force survey's unemployment rate, and no rate is derived from it here.`}
      link={{ href: "/topics/labour/", label: "Labour nationally" }}
    >
      <div className="max-w-3xl">
        <ChartFrame
          title="Usual economic activity, women and men"
          getData={breakdownLink(place, "population_by_economic_activity")}
          finding={`Of ${formatNumber(economicActivity.all.total)} people aged 10 and over, ${pct(all.parts[0].value, economicActivity.all.total)} were usually employed: ${pct(female.parts[0].value, economicActivity.female.total)} of women and ${pct(male.parts[0].value, economicActivity.male.total)} of men.`}
          accent={topicColor("labour")}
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
