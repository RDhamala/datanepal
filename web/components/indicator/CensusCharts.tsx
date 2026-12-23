import { CategoryParts } from "./CategoryParts";
import { SexBars } from "./ProvinceCharts";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { PopulationPyramid } from "@/components/PopulationPyramid";
import {
  facilitiesFor,
  compositionFor,
  numericAt,
  observations,
  type Place,
} from "@/lib/data";
import { censusShare } from "@/lib/breakdowns";
import { formatNumber } from "@/lib/format";
import type { nationalContext } from "@/lib/indicator";

type Share = NonNullable<ReturnType<typeof censusShare>>;
type Props = { id: string; accent: string; source: string; year: number };

export async function Categories({
  id,
  accent,
  source,
  year,
  share,
  place,
}: { share: Share; place: Place } & Props) {
  const data =
    share.dimension === "household_facility"
      ? await facilitiesFor(place)
      : await compositionFor(place, id, share.dimension);
  if (!data || data.total !== share.total)
    throw new Error("Census categories do not match " + id);
  const slices = [...("items" in data ? data.items : data.slices)].sort(
    (a, b) => b.value - a.value,
  );
  const rows = slices.map((s) => ({ name: s.label, value: s.value }));
  const title = share.title;
  return (
    <Section id="categories" title={title}>
      <CategoryParts
        rows={rows}
        look={
          id.startsWith("absent_")
            ? "ribbon"
            : share.dimension === "household_facility" || rows.length > 9
              ? "bars"
              : "stack"
        }
        title={title}
        accent={accent}
        total={share.total}
        year={year}
        source={source}
      />
    </Section>
  );
}

export async function SexComparison({
  id,
  accent,
  source,
  year,
  share,
  places,
}: Props & { share: Share | null; places: Place[] }) {
  if (id !== "literacy_rate" && (!share || !id.startsWith("population_by_")))
    return null;
  const obs = await observations();
  const rows = places
    .flatMap((place) => {
      const records = numericAt(obs, place.place_id, id).filter(
        (r) => r.period_start.startsWith(String(year)) && r.status === "actual",
      );
      const value = (sex: string) => {
        if (!share)
          return records.find((r) => r.dimension_key === "sex=" + sex)?.value_numeric;
        return censusShare(id, records, year, sex === "female" ? "female" : "male")
          ?.share;
      };
      const female = value("female"),
        male = value("male");
      return female == null || male == null
        ? []
        : [{ name: place.name_en, female, male, gap: Math.abs(female - male) }];
    })
    .sort((a, b) => b.gap - a.gap);
  if (!rows.length) return null;
  return (
    <SexBars
      label={share?.label ?? "Literacy rate"}
      accent={accent}
      source={source}
      year={year}
      rows={rows}
      youth={id === "population_by_school_attendance"}
    />
  );
}

export function PopulationAge({
  pop,
  accent,
}: {
  pop: Awaited<ReturnType<typeof nationalContext>>["pop"];
  accent: string;
}) {
  if (!pop?.bands.length) return null;
  const bandYear = pop.bandPeriod ?? pop.period;
  const bandIsProjection = pop?.bandPeriod != null && pop.bandPeriod !== pop.period;
  const under15 = pop
    ? pop.bands
        .filter((b) => /^(0|5|10)-/.test(b.band))
        .reduce((s, b) => s + b.female + b.male, 0)
    : 0;
  const bandTotal = pop ? pop.bands.reduce((s, b) => s + b.female + b.male, 0) : 0;

  const under15Finding = bandTotal
    ? `${Math.round((under15 / bandTotal) * 100)} in every 100 people are under 15.`
    : undefined;
  return (
    <Section id="age" title="Age and sex">
      <div className="max-w-3xl">
        <ChartFrame
          title={`Population by age and sex · ${bandYear} ${bandIsProjection ? "projection" : "census"}`}
          finding={under15Finding}
          accent={accent}
          source={bandIsProjection ? "UNFPA" : "National Statistics Office"}
          status={bandIsProjection ? `${bandYear} projection` : `${bandYear} census`}
          about={
            bandIsProjection
              ? `Age bands come from UNFPA's ${bandYear} projection. The headline population is the ${pop.period} census count, so the two totals differ.`
              : undefined
          }
          table={
            <KitTable
              caption="Population by age and sex"
              columns={[
                { label: "Age" },
                { label: "Women", numeric: true },
                { label: "Men", numeric: true },
              ]}
              rows={pop.bands.map((b) => ({
                key: b.band,
                cells: [b.band, formatNumber(b.female), formatNumber(b.male)],
              }))}
            />
          }
        >
          <div className="dn-chart">
            <PopulationPyramid
              place={{ name: "Nepal" }}
              census={pop.bands.map((b) => [b.male, b.female])}
            />
          </div>
        </ChartFrame>
      </div>
    </Section>
  );
}
