import Link from "next/link";
import {
  geographyScale,
  nationalFigures,
  topicCards,
  type Figure,
} from "@/lib/editorial";
import {
  country,
  indicators,
  liveTopics,
  metricMapFor,
  partyResultsFor,
  placeProfile,
  places,
  populationOf,
  provinces,
  type Place,
} from "@/lib/data";
import { formatChange, formatNumber, formatWithUnit } from "@/lib/format";
import type { Unit } from "@/lib/types";
import { figureText } from "@/components/editorial/format";
import { ROLE } from "@/components/editorial/system";
import { Search } from "@/components/Search";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { QuickStat } from "@/components/kit/Stats";
import { LineCard } from "@/components/prototype/LineCard";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { Spark } from "@/components/prototype/Spark";
import { Columns } from "@/components/prototype/Columns";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { Pyramid } from "@/components/prototype/Pyramid";
import { SeatGrid } from "@/components/prototype/SeatGrid";

/*
  Homepage, Phase 1 of the December 2026 UI plan (docs/design/ui-plan-2026-12.md).

  Search first, with the real inventory under it. Then four headline figures,
  the labelled district map, five charts in the shared frame, and the topics.
  Every finding line is computed from the data it sits above.
*/

const topic = (slug: string) => `var(--color-topic-${slug})`;
const RAMP = (slug?: string) =>
  [1, 2, 3, 4, 5].map((i) =>
    slug ? `var(--color-seq-${slug}-${i})` : `var(--color-seq-${i})`,
  );

/** Full figures for a headline: US$1,536, not the axis's US$1.5k. */
function exact(v: number, unit?: Unit) {
  if (unit?.unit_kind === "currency") {
    const sym = unit.symbol ?? "";
    return v >= 100 ? `${sym}${formatNumber(Math.round(v))}` : `${sym}${v.toFixed(2)}`;
  }
  return formatWithUnit(v, unit);
}

/** What kind of number this is, for the figure footer. */
function statusText(f: Figure) {
  if (f.rawStatus === "projection") return "Projection";
  if (f.rawStatus === "estimate") return "Estimate";
  return f.points.length ? "Annual series" : "Census count";
}

function when(f: Figure) {
  if (f.rawStatus === "projection") return `${f.period} projection`;
  return f.points.length ? f.period : `${f.period} census`;
}

export default async function Home() {
  const [snapshot, trends, topics, scale, inds, ts, np, all] = await Promise.all([
    nationalFigures([
      "population",
      "literacy_rate",
      "gdp_per_capita_usd",
      "cpi_inflation_annual",
    ]),
    nationalFigures([
      "gdp_per_capita_usd",
      "remittances_percent_gdp",
      "cpi_inflation_annual",
      "life_expectancy_at_birth",
    ]),
    topicCards(),
    geographyScale(),
    indicators(),
    liveTopics(),
    country(),
    places(),
  ]);

  const byId = new Map(all.map((p) => [p.place_id, p]));
  const href = (p: Place): string =>
    p.place_type === "province"
      ? `/np/${p.slug}/`
      : `${href(byId.get(p.parent_place_id!)!)}${p.slug}/`;
  const districts = all.filter((p) => p.place_type === "district");

  const [pop, seats, provs, map] = await Promise.all([
    np ? populationOf(np) : null,
    partyResultsFor("hor_fptp_seats_won"),
    provinces(),
    metricMapFor(districts, ["literacy_rate", "population", "households"], {
      maxWidth: 840,
      maxHeight: 560,
    }),
  ]);

  const literacyGap = (
    await Promise.all(
      provs.map(async (p) => {
        const m = (await placeProfile(p))
          .flatMap((t) => t.metrics)
          .find((x) => x.indicatorId === "literacy_rate");
        const women = m?.bySex.find((b) => b.sex === "female")?.value;
        const men = m?.bySex.find((b) => b.sex === "male")?.value;
        return women !== undefined && men !== undefined
          ? { name: p.name_en, women, men }
          : null;
      }),
    )
  ).filter((r): r is NonNullable<typeof r> => r !== null);

  const slugByTopicId = new Map(ts.map((t) => [t.topic_id, t.slug]));
  const topicOf = (indicatorId: string) => {
    const ind = inds.find((i) => i.indicator_id === indicatorId);
    return (ind && slugByTopicId.get(ind.topic_id)) ?? "population";
  };

  /* ------------------------------------------------- computed findings */

  const lit = map?.metrics.find((m) => m.id === "literacy_rate");
  const litRanked = lit ? Object.entries(lit.values).sort((a, b) => b[1] - a[1]) : [];
  const mapFinding =
    litRanked.length > 1
      ? `Literacy runs from ${formatWithUnit(litRanked.at(-1)![1], lit!.unit)} in ${byId.get(litRanked.at(-1)![0])?.name_en} to ${formatWithUnit(litRanked[0][1], lit!.unit)} in ${byId.get(litRanked[0][0])?.name_en}.`
      : undefined;

  const trendFinding = (f: Figure) => {
    const last = f.points.at(-1);
    if (!last) return undefined;
    if (f.indicatorId === "cpi_inflation_annual") {
      const recent = f.points.slice(-10);
      const avg = recent.reduce((s, p) => s + p.value, 0) / recent.length;
      return `Prices rose ${last.value.toFixed(1)}% in ${last.year}, against an average of ${avg.toFixed(1)}% over the ${recent.length} years to then.`;
    }
    const base = f.points.find((p) => p.year === last.year - 10) ?? f.points[0];
    const change = formatChange(base.value, last.value, f.unit);
    const diff = last.value - base.value;
    const moved =
      f.unit?.unit_kind === "duration"
        ? `${diff < 0 ? "down" : "up"} ${Math.abs(diff).toFixed(1)} years`
        : change
          ? `${change.direction === "down" ? "down" : "up"} ${change.text.replace(/^[+-]/, "").replace(" pp", " points")}`
          : "unchanged";
    if (f.unit?.unit_kind === "currency") {
      const times = last.value / base.value;
      return `${exact(last.value, f.unit)} in ${last.year}, ${
        times >= 1.95 ? `${times.toFixed(1)} times` : `${moved} on`
      } the ${base.year} figure of ${exact(base.value, f.unit)}.`;
    }
    return `${formatWithUnit(last.value, f.unit)} in ${last.year}, ${moved} on ${base.year}.`;
  };

  const totalSeats = seats.reduce((s, p) => s + p.value, 0);
  const winner = seats[0];
  const menAheadEverywhere =
    literacyGap.length > 0 && literacyGap.every((r) => r.men > r.women);
  const widest = [...literacyGap].sort(
    (a, b) => b.men - b.women - (a.men - a.women),
  )[0];
  const bandYear = pop ? (pop.bandPeriod ?? pop.period) : null;
  const bandIsProjection = pop?.bandPeriod != null && pop.bandPeriod !== pop.period;
  const under15 = pop
    ? pop.bands
        .filter((b) => /^(0|5|10)-/.test(b.band))
        .reduce((s, b) => s + b.female + b.male, 0)
    : 0;
  const bandTotal = pop ? pop.bands.reduce((s, b) => s + b.female + b.male, 0) : 0;

  return (
    <div className="space-y-20">
      {/* ------------------------------------------------------------ head */}
      <header className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:items-end">
        <div>
          <h1
            className="text-ink text-[clamp(2.75rem,2rem+3vw,4.25rem)] leading-[0.95] font-semibold tracking-[-0.035em]"
            style={ROLE.display}
          >
            Nepal, in data.
          </h1>
          <p
            lang="ne"
            className="text-ink-soft ne mt-2 text-[clamp(1.4rem,1.1rem+1.2vw,1.9rem)]"
            style={{ fontFamily: "var(--font-devanagari)" }}
          >
            नेपाल, तथ्याङ्कमा
          </p>
          <p className="text-ink-soft mt-5 max-w-[44ch] text-[17px] leading-relaxed">
            Official statistics for every province, district and local government, with
            the source of every number.
          </p>
        </div>
        <div>
          <Search
            size="large"
            placeholder="Search a place, topic or dataset"
            examples={["Kathmandu", "literacy", "inflation", "Karnali"]}
          />
          <p className="text-ink-faint mt-3 text-[13px]">
            <Link
              href="/places/"
              className="text-ink-soft no-underline hover:underline"
            >
              {scale.localGovernments} local governments
            </Link>
            {" · "}
            <Link
              href="/places/"
              className="text-ink-soft no-underline hover:underline"
            >
              {scale.districts} districts
            </Link>
            {" · "}
            <Link
              href="/indicators/"
              className="text-ink-soft no-underline hover:underline"
            >
              {scale.indicators} indicators
            </Link>
            {" · "}
            <Link
              href="/datasets/"
              className="text-ink-soft no-underline hover:underline"
            >
              {scale.datasets} datasets
            </Link>
          </p>
        </div>
      </header>

      {/* ---------------------------------------------------- Nepal today */}
      <Section
        title="Nepal today"
        link={{ href: "/indicators/", label: "All indicators" }}
      >
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-4">
          {snapshot.map((f) => {
            const change = f.change
              ? formatChange(f.change.from, f.change.from + f.change.delta, f.unit)
              : null;
            return (
              <QuickStat
                key={f.indicatorId}
                label={f.label}
                value={f.value}
                unit={f.unit}
                text={exact(f.value, f.unit)}
                when={when(f)}
                accent={topic(topicOf(f.indicatorId))}
                extra={
                  <div className="flex items-end justify-between gap-3">
                    <span className="text-ink-faint">
                      {change && change.direction !== "flat" ? (
                        <>
                          <span className="text-ink-soft tabular">{change.text}</span>{" "}
                          on {f.change!.fromYear}
                        </>
                      ) : (
                        (f.source?.publisher ?? "")
                      )}
                    </span>
                    {f.points.length >= 3 && (
                      <Spark
                        points={f.points.slice(-30)}
                        color={topic(topicOf(f.indicatorId))}
                        width={72}
                        height={22}
                      />
                    )}
                  </div>
                }
              />
            );
          })}
        </div>
      </Section>

      {/* ------------------------------------------------------ districts */}
      {map && (
        <Section
          title="The 77 districts"
          sub={mapFinding}
          link={{ href: "/places/", label: "All places" }}
        >
          <ProvinceExplorer
            features={map.features}
            metrics={map.metrics}
            rows={districts.map((d) => ({
              placeId: d.place_id,
              name: d.name_en,
              nameNe: d.name_ne,
              href: href(d),
            }))}
            width={map.width}
            height={map.height}
            noun="districts"
            bins="quantile"
            listHeight={520}
            styles={{
              population: {
                accent: topic("population"),
                ramp: RAMP(),
                topic: "population",
              },
              households: {
                accent: topic("population"),
                ramp: RAMP(),
                topic: "population",
              },
              literacy_rate: {
                accent: topic("education"),
                ramp: RAMP("education"),
                topic: "education",
              },
            }}
          />
        </Section>
      )}

      {/* --------------------------------------------------------- trends */}
      <Section title="Over time" link={{ href: "/indicators/", label: "All series" }}>
        <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
          {trends.map((f) => {
            const t = topicOf(f.indicatorId);
            const slug = f.indicatorId.replace(/_/g, "-");
            return (
              <div key={f.indicatorId}>
                <ChartFrame
                  title={`${f.label}, ${f.points[0]?.year} to ${f.points.at(-1)?.year}`}
                  finding={trendFinding(f)}
                  accent={topic(t)}
                  source={
                    f.source
                      ? `${f.source.publisher}, ${f.source.licence.toUpperCase().replace(/-/g, " ")}`
                      : "World Bank"
                  }
                  status={statusText(f)}
                  about={f.definition ?? undefined}
                  csv={{
                    filename: `nepal-${slug}`,
                    header: ["year", f.unit?.unit_id ?? "value"],
                    rows: f.points.map((p) => [p.year, p.value]),
                  }}
                  table={
                    <KitTable
                      caption={f.label}
                      columns={[{ label: "Year" }, { label: f.label, numeric: true }]}
                      rows={[...f.points].reverse().map((p) => ({
                        key: String(p.year),
                        cells: [p.year, exact(p.value, f.unit)],
                      }))}
                    />
                  }
                >
                  {f.indicatorId === "cpi_inflation_annual" ? (
                    <Columns
                      points={f.points}
                      unit={f.unit}
                      label={f.label}
                      color={topic(t)}
                    />
                  ) : (
                    <LineCard
                      points={f.points}
                      unit={f.unit}
                      label={f.label}
                      color={topic(t)}
                    />
                  )}
                </ChartFrame>
              </div>
            );
          })}
        </div>
      </Section>

      {/* ----------------------------------------------- people, the vote */}
      <Section title="People and the vote">
        <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
          {pop && pop.bands.length > 0 && (
            <ChartFrame
              title="Population by age and sex"
              finding={
                bandTotal
                  ? `${Math.round((under15 / bandTotal) * 100)} in every 100 people are under 15.`
                  : undefined
              }
              accent={topic("population")}
              source={bandIsProjection ? "UNFPA" : "National Statistics Office"}
              status={
                bandIsProjection ? `${bandYear} projection` : `${bandYear} census`
              }
              about={
                bandIsProjection
                  ? `Age bands come from UNFPA's ${bandYear} projection. The headline population is the ${pop.period} census count, so the two totals differ.`
                  : undefined
              }
              csv={{
                filename: "nepal-population-by-age-sex",
                header: ["age_band", "women", "men"],
                rows: pop.bands.map((b) => [b.band, b.female, b.male]),
              }}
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
              />
            </ChartFrame>
          )}

          {literacyGap.length > 0 && (
            <ChartFrame
              title="Literacy of women and men, by province"
              finding={
                menAheadEverywhere && widest
                  ? `Men are more literate than women in all ${literacyGap.length} provinces. The gap is widest in ${widest.name}, at ${(widest.men - widest.women).toFixed(1)} points.`
                  : undefined
              }
              accent={topic("education")}
              source="National Statistics Office"
              status="2021 census"
              about="Share of people aged 5 and over who can read and write. The gap is men minus women, in percentage points."
              csv={{
                filename: "literacy-by-sex-province",
                header: ["province", "women_pct", "men_pct"],
                rows: literacyGap.map((r) => [r.name, r.women, r.men]),
              }}
              table={
                <KitTable
                  caption="Literacy of women and men, by province"
                  columns={[
                    { label: "Province" },
                    { label: "Women", numeric: true },
                    { label: "Men", numeric: true },
                    { label: "Gap (points)", numeric: true },
                  ]}
                  rows={literacyGap.map((r) => ({
                    key: r.name,
                    cells: [
                      r.name,
                      `${r.women.toFixed(1)}%`,
                      `${r.men.toFixed(1)}%`,
                      (r.men - r.women).toFixed(1),
                    ],
                  }))}
                />
              }
            >
              <Dumbbell
                items={literacyGap}
                caption="Literacy rate of women and men in each province, 2021 census"
              />
            </ChartFrame>
          )}

          {winner && (
            <div className="lg:col-span-2">
              <ChartFrame
                title="Directly elected seats, House of Representatives"
                finding={`${winner.name} won ${winner.value} of ${totalSeats} seats.`}
                accent={topic("elections")}
                source="Election Commission Nepal"
                status="Election result"
                about="First past the post seats only. One square is one seat. Proportional seats are allocated separately."
                csv={{
                  filename: "hor-fptp-seats",
                  header: ["party", "seats"],
                  rows: seats.map((p) => [p.name, p.value]),
                }}
                table={
                  <KitTable
                    caption="Seats won by party"
                    columns={[{ label: "Party" }, { label: "Seats", numeric: true }]}
                    rows={seats.map((p) => ({
                      key: p.partyId,
                      cells: [p.name, p.value],
                    }))}
                  />
                }
              >
                <SeatGrid
                  caption="Seats won by party"
                  color={topic("elections")}
                  parties={seats.map((p) => ({
                    id: p.partyId,
                    name: p.name,
                    seats: p.value,
                  }))}
                />
              </ChartFrame>
            </div>
          )}
        </div>
      </Section>

      {/* --------------------------------------------------------- topics */}
      <Section title="Topics" link={{ href: "/topics/", label: "All topics" }}>
        <ul className="m-0 grid list-none gap-x-12 p-0 md:grid-cols-2">
          {topics.map((t) => (
            <li key={t.id} className="border-line border-b">
              <Link
                href={`/topics/${t.slug}/`}
                className="group grid grid-cols-[3px_minmax(0,1fr)_auto] items-center gap-4 py-3.5 no-underline"
              >
                <span
                  aria-hidden="true"
                  className="h-9 w-[3px]"
                  style={{ background: topic(t.slug) }}
                />
                <span className="min-w-0">
                  <span className="text-ink block text-[15px] font-medium group-hover:underline">
                    {t.name}
                    {t.nameNe && (
                      <span
                        lang="ne"
                        className="text-ink-faint ne ml-2 text-[12px] font-normal"
                      >
                        {t.nameNe}
                      </span>
                    )}
                  </span>
                  <span className="text-ink-faint block truncate text-[12px]">
                    {t.headline
                      ? `${t.headline.label}, ${t.headline.period}`
                      : `${t.indicatorCount} indicators`}
                  </span>
                </span>
                <span className="flex items-center gap-4">
                  {t.headline && t.headline.points.length >= 3 && (
                    <span className="hidden sm:block">
                      <Spark
                        points={t.headline.points.slice(-30)}
                        color={topic(t.slug)}
                        width={72}
                        height={22}
                      />
                    </span>
                  )}
                  {t.headline && (
                    <span className="text-ink tabular text-right text-[16px] font-semibold">
                      {figureText(t.headline)}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** A section opens on a heavy rule, with its heading, a finding and one link. */
function Section({
  title,
  sub,
  link,
  children,
}: {
  title: string;
  sub?: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section className="border-ink border-t-2 pt-4">
      <div className="mb-8 flex items-baseline justify-between gap-6">
        <div>
          <h2
            className="text-ink text-[clamp(1.5rem,1.25rem+0.8vw,1.9rem)] leading-tight font-semibold tracking-[-0.015em]"
            style={ROLE.section}
          >
            {title}
          </h2>
          {sub && <p className="text-ink-soft mt-1 text-[14px]">{sub}</p>}
        </div>
        {link && (
          <Link
            href={link.href}
            className="shrink-0 text-[13px] no-underline hover:underline"
          >
            {link.label} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
