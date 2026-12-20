import { ATTRIBUTION_UNAVAILABLE } from "@/lib/phrases";
import Link from "next/link";
import { licenceText } from "@/lib/licence";
import {
  geographyScale,
  nationalFigures,
  topicCards,
  type Figure,
} from "@/lib/editorial";
import {
  country,
  indicatorSlug,
  indicators,
  liveTopics,
  metricMapFor,
  places,
  residenceReconciliation,
  type Place,
} from "@/lib/data";
import { formatChange } from "@/lib/format";
import { residenceSentence } from "@/components/place/ResidenceNote";
import { changeCell, changeHeading, exactValue, trendFinding } from "@/lib/findings";
import { figureText } from "@/components/editorial/format";
import { ROLE } from "@/components/editorial/system";
import { Search } from "@/components/Search";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { getDataFor } from "@/lib/exports";
import { Section } from "@/components/kit/Section";
import { topicColor as topic, topicRamp as RAMP } from "@/components/kit/topic";
import { QuickStat } from "@/components/kit/Stats";
import { LineCard } from "@/components/prototype/LineCard";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { Spark } from "@/components/prototype/Spark";
import { Columns } from "@/components/prototype/Columns";

/*
  Homepage, Phase 1 of the December 2026 UI plan (docs/design/ui-plan-2026-12.md).

  Search first, with the real inventory under it. Then four headline figures,
  the labelled district map, five charts in the shared frame, and the topics.
  Every finding line is computed from the data it sits above.
*/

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

  const map = await metricMapFor(
    districts,
    ["literacy_rate", "population", "households"],
    { maxWidth: 840, maxHeight: 560 },
  );

  const slugByTopicId = new Map(ts.map((t) => [t.topic_id, t.slug]));
  const topicOf = (indicatorId: string) => {
    const ind = inds.find((i) => i.indicator_id === indicatorId);
    return (ind && slugByTopicId.get(ind.topic_id)) ?? "population";
  };

  /* ------------------------------------------------- computed findings */

  /*
    The map's caption is computed inside ProvinceExplorer from whichever
    measure is selected. It used to be a literacy sentence computed here,
    which stayed on screen over the Population and Households maps.
  */
  const residence = np ? await residenceReconciliation(np.place_id) : null;
  const mapNotes: Record<string, string> =
    residence && np && residence.institutional > 0
      ? { population: residenceSentence(residence, np, "districts") }
      : {};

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
            examples={[
              "Kathmandu",
              "Simkot literacy",
              "inflation",
              "Kathmandu District vs Humla District",
            ]}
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

      {/* ----------------------------------------------- Nepal at a glance */}
      <Section
        title="Nepal at a glance"
        link={{ href: "/indicators/", label: "All statistics" }}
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
                text={exactValue(f.value, f.unit)}
                when={when(f)}
                accent={topic(topicOf(f.indicatorId))}
                href={`/indicators/${indicatorSlug(f.indicatorId)}/`}
                extra={
                  <div className="flex items-end justify-between gap-3">
                    <span className="text-ink-faint">
                      {change && change.direction !== "flat" ? (
                        <>
                          <span className="text-ink-soft tabular">
                            {change.text.replace(/ pp$/, "")}
                            {/ pp$/.test(change.text) && (
                              <>
                                {" "}
                                <abbr title="percentage points">pp</abbr>
                              </>
                            )}
                          </span>{" "}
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

      {/* --------------------------------------------------------- topics */}
      <Section
        title="Statistics by topic"
        sub="Each topic gathers its charts, rankings and every indicator behind them."
        link={{ href: "/indicators/", label: "All topics" }}
      >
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
      {/* ------------------------------------------------------ districts */}
      {map && (
        <Section
          title="Compare the 77 districts"
          sub="Choose a measure to map and rank every district. Select a district for its full profile."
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
            summary
            notes={mapNotes}
            getData={Object.fromEntries(
              map.metrics.map((m) => [
                m.id,
                getDataFor(m.id, "district", { chartShowsAll: true }),
              ]),
            )}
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
      <Section
        title="How Nepal has changed"
        link={{ href: "/indicators/", label: "All series" }}
      >
        <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
          {trends.map((f) => {
            const t = topicOf(f.indicatorId);
            return (
              <div key={f.indicatorId}>
                <ChartFrame
                  title={`${f.label}, ${f.points[0]?.year} to ${f.points.at(-1)?.year}`}
                  finding={trendFinding(f.indicatorId, f.points, f.unit)}
                  accent={topic(t)}
                  source={
                    f.source
                      ? `${f.source.publisher}, ${licenceText(f.source.licence)}`
                      : ATTRIBUTION_UNAVAILABLE
                  }
                  status={statusText(f)}
                  about={f.definition ?? undefined}
                  getData={getDataFor(f.indicatorId, "country")}
                  table={
                    <KitTable
                      caption={f.label}
                      columns={[
                        { label: "Year" },
                        { label: f.label, numeric: true },
                        { label: changeHeading(f.unit), numeric: true },
                      ]}
                      rows={f.points
                        .map((p, i) => ({
                          key: String(p.year),
                          cells: [
                            p.year,
                            exactValue(p.value, f.unit),
                            changeCell(f.points[i - 1], p, f.unit),
                          ],
                        }))
                        .reverse()}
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

      {/*
        The population pyramid, the literacy gap by sex and the seat grid were
        here. Each is on its topic page, linked from "Statistics by topic"
        above; the homepage keeps the trends and stays short.
      */}
    </div>
  );
}
