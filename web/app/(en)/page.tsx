import { ATTRIBUTION_UNAVAILABLE } from "@/lib/phrases";
import Link from "@/components/kit/Link";
import { licenceText } from "@/lib/licence";
import { geographyScale, nationalFigures, type Figure } from "@/lib/editorial";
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
import { residenceSentence } from "@/components/place/ResidenceNote";
import { changeCell, changeHeading, exactValue, trendFinding } from "@/lib/findings";
import { ROLE } from "@/components/editorial/system";
import { Search } from "@/components/Search";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { topicColor as topic, topicRamp as RAMP } from "@/components/kit/topic";
import { LineCard } from "@/components/prototype/LineCard";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { Columns } from "@/components/prototype/Columns";
import { TopicList } from "@/components/HomeTopics";
import "./home.css";

/** What kind of number this is, for the figure footer. */
function statusText(f: Figure) {
  if (f.rawStatus === "projection") return "Projection";
  if (f.rawStatus === "estimate") return "Estimate";
  return f.points.length ? "Annual series" : "Census count";
}

// Keep the catalogue caveat in the trend chart's "About this data" panel.
function sourceNote(f: Figure) {
  if (f.indicatorId !== "cpi_inflation_annual") return undefined;
  return f.source?.caveats?.find((c) => /inflation/i.test(c));
}

function when(f: Figure) {
  if (f.rawStatus === "projection") return `${f.period} projection`;
  return f.points.length ? f.period : `${f.period} census`;
}

export default async function Home() {
  const [snapshot, trends, scale, inds, ts, np, all] = await Promise.all([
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

  const topics = ts.filter((t) => t.indicator_count > 0);
  const priority = ["population", "education", "economy", "government", "health"];
  const order = (slug: string) => {
    const index = priority.indexOf(slug);
    return index < 0 ? priority.length : index;
  };
  topics.sort((a, b) => order(a.slug) - order(b.slug));

  const residence = np ? await residenceReconciliation(np.place_id) : null;
  const mapNotes: Record<string, string> =
    residence && np && residence.institutional > 0
      ? { population: residenceSentence(residence, np, "districts") }
      : {};

  return (
    <div className="dn-home">
      <header className="home-intro">
        <div>
          <h1 style={ROLE.display}>
            Nepal, in data<span>.</span>
          </h1>
          <p lang="ne" className="ne">
            नेपाल, तथ्याङ्कमा
          </p>
          <p>Official statistics by place and topic.</p>
        </div>
        <div>
          <Search
            size="home"
            placeholder="Search a place or topic"
            examples={["Kathmandu", "Simkot", "Literacy", "Budget"]}
          />
          <nav className="home-coverage" aria-label="Browse places">
            <Link href="/np/">Nepal</Link>
            <Link href="/np/#subplaces">Browse {scale.provinces} provinces →</Link>
          </nav>
        </div>
      </header>

      <Section title="Nepal at a glance">
        <div className="home-facts">
          {snapshot.map((f) => (
            <Link
              key={f.indicatorId}
              href={`/indicators/${indicatorSlug(f.indicatorId)}/`}
            >
              <span className="qs-label">
                <span
                  aria-hidden="true"
                  className="h-3 w-[3px] shrink-0"
                  style={{ background: topic(topicOf(f.indicatorId)) }}
                />
                {f.indicatorId === "cpi_inflation_annual" ? "Inflation" : f.label}
              </span>
              <span className="fig-num">{exactValue(f.value, f.unit)}</span>
              <span className="qs-when">
                {when(f)} ·{" "}
                {f.source?.publisher === "National Statistics Office" ? (
                  <abbr title={f.source.publisher}>NSO</abbr>
                ) : (
                  (f.source?.publisher ?? ATTRIBUTION_UNAVAILABLE)
                )}
              </span>
            </Link>
          ))}
        </div>
      </Section>

      <Section
        title="Explore by topic"
        link={{ href: "/indicators/", label: `${scale.indicators} total indicators` }}
      >
        <TopicList
          topics={topics.map(({ slug, name_en, name_ne }) => ({
            slug,
            name: name_en,
            nameNe: name_ne,
          }))}
        />
      </Section>

      {map && (
        <Section
          title={`Explore ${districts.length} districts`}
          link={{ href: "/compare/", label: "Compare" }}
        >
          <ProvinceExplorer
            previewRows={5}
            features={map.features}
            groups={map.groups}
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
          <p className="text-ink-faint mt-4 text-[12px]">
            <Link href="/about/#maps" className="hit">
              Map credits
            </Link>{" "}
            · OCHA and Open Knowledge Nepal
          </p>
        </Section>
      )}

      {/* --------------------------------------------------------- trends */}
      <Section title="How Nepal has changed">
        <div className="home-trends grid gap-x-14 gap-y-8 lg:grid-cols-2">
          {trends.map((f) => {
            const t = topicOf(f.indicatorId);
            const title =
              f.indicatorId === "remittances_percent_gdp"
                ? "Remittances received"
                : f.indicatorId === "cpi_inflation_annual"
                  ? "Consumer price inflation"
                  : f.label;
            return (
              <div key={f.indicatorId}>
                <ChartFrame
                  title={title}
                  accent={topic(t)}
                  source={
                    f.source
                      ? `${f.source.publisher}, ${licenceText(f.source.licence)}`
                      : ATTRIBUTION_UNAVAILABLE
                  }
                  status={statusText(f)}
                  about={
                    [
                      trendFinding(f.indicatorId, f.points, f.unit),
                      f.definition,
                      sourceNote(f),
                    ]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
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
                      headline
                      points={f.points}
                      unit={f.unit}
                      label={f.label}
                      color={topic(t)}
                    />
                  ) : (
                    <LineCard
                      indicatorId={f.indicatorId}
                      headline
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
    </div>
  );
}
