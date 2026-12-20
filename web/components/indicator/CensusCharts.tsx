import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { Pyramid } from "@/components/prototype/Pyramid";
import { compositionFor, numericAt, observations, type Place } from "@/lib/data";
import { shareText, censusShare } from "@/lib/breakdowns";
import { formatNumber } from "@/lib/format";
import { getDataFor } from "@/lib/exports";
import type { nationalContext } from "@/lib/indicator";
import { ShareChart, type GraphicRow } from "./ShareChart";

type Share = NonNullable<ReturnType<typeof censusShare>>;
type Props = { id: string; accent: string; source: string; year: number };

export function ValueBars({
  rows,
  accent,
  ceiling,
}: {
  rows: GraphicRow[];
  accent: string;
  ceiling?: number;
}) {
  const max = ceiling ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="value-bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span>{r.label}</span>
          <strong>{r.text}</strong>
          <div aria-hidden="true">
            <span style={{ width: (100 * r.value) / max + "%", background: accent }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export async function Categories({
  id,
  accent,
  source,
  year,
  share,
  place,
}: { share: Share; place: Place } & Props) {
  const data = await compositionFor(place, id, share.dimension);
  if (!data || data.total !== share.total)
    throw new Error("Census categories do not match " + id);
  const slices = [...data.slices].sort((a, b) => b.value - a.value);
  const rows = slices.map((s) => ({
    label: s.label,
    value: (100 * s.value) / data.total,
    text: shareText((100 * s.value) / data.total),
  }));
  const title = share.title;
  return (
    <Section id="categories" title={title}>
      <ChartFrame
        title={`Nepal · ${year} census`}
        finding={`${formatNumber(share.total)} ${
          share.base
        } in total. Each bar shows a share of that total.`}
        accent={accent}
        source={source}
        status={`${year} census`}
        getData={getDataFor(id, "country", { breakdown: true })}
        table={
          <KitTable
            caption={title}
            columns={[
              { label: "Category" },
              { label: "Count", numeric: true },
              { label: "Share", numeric: true },
            ]}
            rows={slices.map((s, i) => ({
              key: s.id,
              cells: [s.label, formatNumber(s.value), rows[i].text],
            }))}
          />
        }
      >
        <ValueBars rows={rows} accent={accent} ceiling={100} />
      </ChartFrame>
      <ShareChart
        rows={rows}
        title={title}
        source={`${source} · Nepal, ${year} census · ${formatNumber(share.total)} ${
          share.base
        }`}
        ceiling={100}
      />
    </Section>
  );
}

export function ProvinceBars({
  id,
  accent,
  source,
  year,
  rows,
  label,
  percent,
  share,
}: Props & { rows: GraphicRow[]; label: string; percent: boolean; share: boolean }) {
  if (!rows.length) return null;
  const first = rows[0],
    last = rows[rows.length - 1];
  const finding = percent
    ? `The gap between ${first.label} and ${last.label} is ${(
        first.value - last.value
      ).toFixed(1)} percentage points.`
    : `${first.label} has the highest count (${first.text}), followed by ${rows[1]?.label} (${rows[1]?.text}).`;
  const title = `${label} by province`;
  return (
    <Section id="provinces" title="Compare provinces">
      <ChartFrame
        title={title}
        finding={finding}
        accent={accent}
        source={source}
        status={`${year} census`}
        getData={getDataFor(id, "province", { breakdown: share, chartShowsAll: true })}
        table={
          <KitTable
            caption={title}
            columns={[
              { label: "Province" },
              { label: percent ? "Share" : "Count", numeric: true },
            ]}
            rows={rows.map((r) => ({ key: r.label, cells: [r.label, r.text] }))}
          />
        }
      >
        <ValueBars rows={rows} accent={accent} ceiling={percent ? 100 : undefined} />
      </ChartFrame>
      {!share && (
        <ShareChart
          title={title}
          source={`${source} · Nepal, ${year} census`}
          rows={rows}
          ceiling={percent ? 100 : undefined}
        />
      )}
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
  const title = share?.label ?? "Literacy rate";
  return (
    <Section id="sex" title="Women and men">
      <ChartFrame
        title={`${title} by province`}
        source={source}
        accent={accent}
        status={`${year} census`}
        finding={`The widest gap is in ${rows[0].name} at ${rows[0].gap.toFixed(
          1,
        )} percentage points. Each percentage uses the total for that sex.`}
        getData={getDataFor(id, "province", { breakdown: true, chartShowsAll: true })}
        table={
          <KitTable
            caption={title}
            columns={[
              { label: "Province" },
              { label: "Women", numeric: true },
              { label: "Men", numeric: true },
            ]}
            rows={rows.map((r) => ({
              key: r.name,
              cells: [r.name, shareText(r.female), shareText(r.male)],
            }))}
          />
        }
      >
        <ul className="paired-bars">
          {rows.map((r) => (
            <li key={r.name}>
              <strong>{r.name}</strong>
              {[r.female, r.male].map((n, i) => (
                <div key={i}>
                  <span>{i ? "Men" : "Women"}</span>
                  <div>
                    <div
                      style={{
                        width: n + "%",
                        background: i
                          ? "var(--color-series-2)"
                          : "var(--color-series-1)",
                      }}
                    />
                  </div>
                  <span>{shareText(n)}</span>
                </div>
              ))}
            </li>
          ))}
        </ul>
      </ChartFrame>
    </Section>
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
  const bandYear = pop ? (pop.bandPeriod ?? pop.period) : null;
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
          title="Population by age and sex"
          getData={getDataFor("population", "country", { breakdown: true })}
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
          <Pyramid
            bands={pop.bands}
            caption={`Nepal's population by five-year age group and sex, ${bandYear}`}
            finding={under15Finding}
          />
        </ChartFrame>
      </div>
    </Section>
  );
}
