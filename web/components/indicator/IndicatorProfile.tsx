import { breakdowns, censusShare } from "@/lib/breakdowns";
import {
  ValueBars,
  Categories,
  PopulationAge,
  ProvinceBars,
  SexComparison,
} from "./CensusCharts";
import { ShareChart } from "./ShareChart";
import { ConstituencyFinder } from "@/components/topic/ConstituencyFinder";
import { finderRow } from "@/components/topic/ElectionDashboard";
import Link from "next/link";
import {
  comparisonFor,
  numericAt,
  constituencyResults,
  datasetsOf,
  indicatorSlug,
  indicatorsOfTopic,
  metricMapFor,
  observations,
  partyResultsFor,
  places,
  producerOf,
  topics,
  units,
  type Indicator,
} from "@/lib/data";
import { ATTRIBUTION_UNAVAILABLE } from "@/lib/phrases";
import { hrefOf, nationalFigures } from "@/lib/editorial";
import { formatNumber, formatWithUnit } from "@/lib/format";
import { scriptAttrs } from "@/lib/lang";
import { licenceText } from "@/lib/licence";
import {
  changeCell,
  changeHeading,
  exactValue,
  trendFinding,
  movement,
  tenYearBase,
} from "@/lib/findings";
import {
  headlineOf,
  localGroupsOf,
  nationalContext,
  sourcesOfIndicator,
} from "@/lib/indicator";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { getDataFor } from "@/lib/exports";
import { DotStrip, StripGroup } from "@/components/kit/DotStrip";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { RankList } from "@/components/kit/RankList";
import { Section } from "@/components/kit/Section";
import { QuickStat } from "@/components/kit/Stats";
import { topicColor, topicRamp } from "@/components/kit/topic";
import { Columns } from "@/components/prototype/Columns";
import { LineCard } from "@/components/prototype/LineCard";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { SeatGrid } from "@/components/prototype/SeatGrid";
import { SourceNote } from "@/components/ui";
import { ResidenceNote } from "@/components/place/ResidenceNote";

/*
  Indicator page, Phase 3 of the December 2026 UI plan.

  Two templates in one component, chosen by the shape of the data rather than
  by the indicator's name:

  - a national annual series (the 28 World Bank indicators): the answer, the
    change over ten years, one large chart, then the rest of the topic;
  - a census measure published below the national level: the answer, the
    highest and lowest district, the district map, then every local
    government on one scale, province by province.

  A third shape, a result by party, has no national total at all. It leads
  with the largest party, labelled as one, and shows every party.
*/

const STATUS_WORD: Record<string, string> = {
  actual: "",
  allocation: "allocation",
  estimate: "estimate",
  projection: "projection",
  provisional: "provisional",
};

export async function IndicatorProfile({ indicator: ind }: { indicator: Indicator }) {
  const [us, allTopics, all, ctx] = await Promise.all([
    units(),
    topics(),
    places(),
    nationalContext(),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const country = all.find((p) => p.place_type === "country");
  const unit = us.find((u) => u.unit_id === ind.default_unit_id);
  const topic = allTopics.find((t) => t.topic_id === ind.topic_id);
  const accent = topicColor(topic?.slug ?? "population");
  const id = ind.indicator_id;

  const [[fig], headline, provinces, districtsData, { sources }] = await Promise.all([
    nationalFigures([id]),
    headlineOf(id),
    comparisonFor(id, "province"),
    comparisonFor(id, "district"),
    sourcesOfIndicator([id]),
  ]);

  // Constituency results sit on seats, not on the administrative ladder, so
  // neither comparison above finds them. Without this check the page told a
  // reader that a 165-seat breakdown was "published for Nepal as a whole".
  const constituencyIds = new Set(
    all.filter((p) => p.place_type === "electoral_constituency").map((p) => p.place_id),
  );
  const obs = await observations();
  const year = districtsData.period;
  const breakdown = breakdowns[id];
  const shareAt = (placeId: string) =>
    censusShare(id, numericAt(obs, placeId, id), year);
  const share = country && breakdown ? shareAt(country.place_id) : null;
  if (breakdown && !share)
    throw new Error("Incomplete national census partition for " + id);
  const measure = share?.label ?? ind.name_en;
  const asShares = (data: typeof provinces) => {
    if (!share) return data;
    const rows = data.rows
      .flatMap(({ place }) => {
        const value = shareAt(place.place_id)?.share;
        return value === undefined ? [] : [{ place, value }];
      })
      .sort((a, b) => b.value - a.value);
    return { ...data, unit: us.find((u) => u.unit_id === "percent"), rows };
  };
  const districtCmp = asShares(districtsData),
    provinceCmp = asShares(provinces);
  const byConstituency = obs.some(
    (o) =>
      o.indicator_id === id && o.place_id !== null && constituencyIds.has(o.place_id),
  );

  const seats = byConstituency ? await constituencyResults() : [];
  const provinceResults = Array.from(new Set(seats.map((s) => s.province)))
    .map((name) => {
      const group = seats.filter((s) => s.province === name);
      const value =
        id === "hor_fptp_votes_received"
          ? group.reduce((total, s) => total + s.totalVotes, 0)
          : group.length;
      return { label: name, value, text: formatNumber(value) };
    })
    .sort((a, b) => b.value - a.value);
  const electionTitle =
    id === "hor_fptp_votes_received"
      ? "Direct votes counted by province"
      : "Directly elected seats by province";
  const distribution = ctx.distributions.find((d) => d.indicatorId === id);
  const parties = distribution ? await partyResultsFor(id) : [];
  const kind: "series" | "subnational" | "distribution" | "single" = distribution
    ? "distribution"
    : districtCmp.rows.length
      ? "subnational"
      : fig && fig.points.length >= 3
        ? "series"
        : "single";

  /*
    The producer of the figures on this page, resolved from the observations
    that supplied them -- the headline's own dataset, then (for a measure with
    no national value, like a seat's elected member) the one dataset every
    observation of it came from. Never `sources[0]`: that list also carries
    the boundary and name publishers, and the constituency pages credited
    OCHA for the Election Commission's results by taking its first entry.
  */
  const observedFrom = await datasetsOf([id]);
  const producer =
    producerOf(headline?.datasetId) ??
    (observedFrom.length === 1 ? producerOf(observedFrom[0]) : null);
  const producerName = fig?.source?.publisher ?? producer?.publisher ?? null;
  const producerLicence = fig?.source?.licence ?? producer?.licence ?? null;
  const sourceLine = producerName
    ? `${producerName}, ${licenceText(producerLicence ?? "unknown")}`
    : ATTRIBUTION_UNAVAILABLE;
  // A measure held as text (a seat's elected member) has no arithmetic at all.
  const isText = ind.value_type === "text";
  // Districts and local governments are compared on the census where it
  // exists; credit whoever published the rows actually drawn.
  const districtSource =
    districtCmp.datasetIds
      .map((d) => producerOf(d)?.publisher)
      .filter(Boolean)
      .join(" and ") || ATTRIBUTION_UNAVAILABLE;

  /* -------------------------------------------------- related measures */
  const siblings = (await indicatorsOfTopic(ind.topic_id)).filter(
    (i) => i.indicator_id !== id,
  );
  const related: MeasureItem[] = await Promise.all(
    siblings.map(async (s) => {
      const h = await headlineOf(s.indicator_id);
      const part =
        country && h && breakdowns[s.indicator_id]
          ? censusShare(
              s.indicator_id,
              numericAt(obs, country.place_id, s.indicator_id),
              Number(h.period),
            )
          : null;
      const status = h?.status ? (STATUS_WORD[h.status] ?? "") : "";
      return {
        id: s.indicator_id,
        name: s.name_en,
        nameNe: s.name_ne,
        href: `/indicators/${indicatorSlug(s.indicator_id)}/`,
        value: part?.text ?? (h ? exactValue(h.value, h.unit) : undefined),
        when: part
          ? part.label + " · " + h?.period
          : h
            ? h.leading
              ? `Largest ${h.leading.dimensionName.toLowerCase()}, ${h.period}`
              : `${h.period}${
                  status ? ` ${status}` : h.points.length < 3 ? " census" : ""
                }`
            : undefined,
        points: h?.points,
      };
    }),
  );

  /* --------------------------------------------------------- the answer */
  const answer = (() => {
    if (kind === "distribution" && parties[0] && headline?.leading) {
      const total = parties.reduce((s, p) => s + p.value, 0);
      return id === "hor_pr_vote_share_pct"
        ? `${
            parties[0].name
          } took the largest share of the proportional vote, ${formatWithUnit(
            parties[0].value,
            unit,
          )}, in ${headline.period}.`
        : id === "hor_fptp_seats_won"
          ? `${parties[0].name} won ${formatNumber(
              parties[0].value,
            )} of the ${formatNumber(total)} directly elected seats in ${
              headline.period
            }.`
          : `${parties[0].name} received ${formatNumber(
              parties[0].value,
            )} of ${formatNumber(total)} proportional votes in ${headline.period}.`;
    }
    return null;
  })();

  /* ------------------------------------------------------ series facts */
  const last = fig?.points.at(-1);
  const base = fig && tenYearBase(fig.points);
  const gaps = fig?.points.some(
    (p, i, points) => i > 0 && p.year > points[i - 1].year + 1,
  );
  const trendSummary = () => {
    if (!fig || !base || !last) return;
    if (id === "cpi_inflation_annual") return trendFinding(id, fig.points, fig.unit);
    const change = movement(base.value, last.value, fig.unit);
    return `${change.charAt(0).toUpperCase() + change.slice(1)} from ${exactValue(
      base.value,
      fig.unit,
    )} in ${base.year}.`;
  };

  /* ------------------------------------------------- subnational facts */
  const districtsHigh = districtCmp.rows[0];
  const districtsLow = districtCmp.rows.at(-1);
  const districts = all.filter((p) => p.place_type === "district");
  const map =
    kind === "subnational"
      ? await metricMapFor(districts, [id], { maxWidth: 840, maxHeight: 560 })
      : null;
  const local = kind === "subnational" ? await localGroupsOf(id) : null;
  const provValue = new Map(provinceCmp.rows.map((r) => [r.place.place_id, r.value]));
  const groups = (local?.groups ?? [])
    .map((g) => ({
      ...g,
      points: share
        ? g.points.flatMap((p) => {
            const value = shareAt(p.id)?.share;
            return value === undefined ? [] : [{ ...p, value }];
          })
        : g.points,
    }))
    .filter((g) => g.points.length > 0)
    .map((g) => ({ ...g, value: provValue.get(g.province.place_id) }))
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const allLocal = groups.flatMap((g) => g.points.map((p) => p.value));
  const ordered = [...allLocal].sort((a, b) => a - b);
  const quartile = (f: number) => ordered[Math.round(f * (ordered.length - 1))];
  const domain: [number, number] | undefined = allLocal.length
    ? [Math.min(...allLocal), Math.max(...allLocal)]
    : undefined;
  const levelNoun = local?.level === "district" ? "districts" : "local governments";
  // Counts of people are heavy-tailed: one metropolis against hundreds of
  // rural municipalities. A log scale keeps the hundreds from piling into
  // the first few pixels. Rates are read on their own linear scale.
  const logScale = districtCmp.unit?.unit_kind === "count";
  const median = (vs: number[]) => {
    const s = [...vs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  const censusWhen = `${districtCmp.period} census`;
  const mapMetrics = share
    ? [
        {
          id,
          label: measure,
          unit: districtCmp.unit,
          values: Object.fromEntries(
            districtCmp.rows.map((r) => [r.place.place_id, r.value]),
          ),
        },
      ]
    : map?.metrics;
  const percent = districtCmp.unit?.unit_id === "percent";
  const prop = { id, year, accent, source: districtSource };
  const statusWord = fig ? STATUS_WORD[fig.rawStatus] : "";

  return (
    <div className="indicator-story">
      <PageHead
        crumbs={[
          { name: "Nepal", href: "/" },
          { name: "Topics", href: "/indicators/" },
          ...(topic ? [{ name: topic.name_en, href: `/topics/${topic.slug}/` }] : []),
        ]}
        eyebrow={
          topic
            ? { label: topic.name_en, href: `/topics/${topic.slug}/`, accent }
            : undefined
        }
        title={ind.name_en}
        titleNe={ind.name_ne}
        lede={
          share?.intro ??
          (byConstituency
            ? "Search the 2026 House of Representatives results by constituency, party or elected member."
            : ind.definition)
        }
      />

      {/* ------------------------------------------------------- answer */}
      {kind === "subnational" && (
        <section aria-labelledby="answer">
          <h2 id="answer" className="sr-only">
            Latest figure
          </h2>
          {share && (
            <div className="headline-share">
              <strong>{share.text}</strong>
              <div>
                <b>{share.label}</b>
                <p>
                  {formatNumber(share.count)} of {formatNumber(share.total)}{" "}
                  {share.base} · Nepal, {censusWhen}
                </p>
              </div>
            </div>
          )}
          {!share && kind === "subnational" && (
            <div className="indicator-stats">
              {fig && (
                <QuickStat
                  label="Nepal"
                  value={fig.value}
                  unit={fig.unit}
                  text={exactValue(fig.value, fig.unit)}
                  when={
                    fig.points.length
                      ? `${fig.period}${statusWord ? ` ${statusWord}` : ""}`
                      : `${fig.period} ${
                          fig.rawStatus === "projection" ? "projection" : "census"
                        }`
                  }
                  accent={accent}
                />
              )}

              {districtsHigh && districtsLow && (
                <>
                  <QuickStat
                    label="Highest district"
                    value={districtsHigh.value}
                    unit={districtCmp.unit}
                    text={exactValue(districtsHigh.value, districtCmp.unit)}
                    when={districtsHigh.place.name_en}
                  />
                  <QuickStat
                    label="Lowest district"
                    value={districtsLow.value}
                    unit={districtCmp.unit}
                    text={exactValue(districtsLow.value, districtCmp.unit)}
                    when={districtsLow.place.name_en}
                  />
                </>
              )}
            </div>
          )}
        </section>
      )}
      {share && country && <Categories {...prop} share={share} place={country} />}
      {byConstituency && (
        <Section
          id="constituencies"
          title="Find a constituency"
          sub="Each seat has its own result. The margin is the number of votes separating the winner and runner-up."
        >
          <ConstituencyFinder rows={seats.map(finderRow)} accent={accent} />
          <p>
            <Link href="/topics/elections/#constituencies">
              Explore the national election results
            </Link>{" "}
            ·{" "}
            <Link href={getDataFor(id, "constituency")?.href ?? "/datasets/"}>
              Get data
            </Link>
          </p>
          <ChartFrame
            title={electionTitle}
            accent={accent}
            source="Election Commission Nepal"
            status="2026 election"
            finding={`${provinceResults[0].label} has the largest total across its constituencies (${provinceResults[0].text}).`}
            table={
              <KitTable
                caption={electionTitle}
                columns={[
                  { label: "Province" },
                  {
                    label: id === "hor_fptp_votes_received" ? "Votes" : "Seats",
                    numeric: true,
                  },
                ]}
                rows={provinceResults.map((r) => ({
                  key: r.label,
                  cells: [r.label, r.text],
                }))}
              />
            }
          >
            <ValueBars rows={provinceResults} accent={accent} />
          </ChartFrame>
          <ShareChart
            title={electionTitle}
            source="Election Commission Nepal · House of Representatives, 2026"
            rows={provinceResults}
          />
        </Section>
      )}

      {/* ------------------------------------------------------- series */}
      {kind === "series" && fig && (
        <Section id="trend" title="National trend">
          <ChartFrame
            title={`${exactValue(last!.value, fig.unit)} in ${last!.year}`}
            finding={trendSummary()}
            accent={accent}
            source={sourceLine}
            status={fig.rawStatus === "estimate" ? "Estimate" : "Annual series"}
            about={aboutText(ind, unit)}
            getData={getDataFor(id, "country")}
            table={
              <KitTable
                caption={ind.name_en}
                columns={[
                  { label: "Year" },
                  { label: ind.name_en, numeric: true },
                  { label: changeHeading(fig.unit), numeric: true },
                ]}
                rows={fig.points
                  .map((p, i) => ({
                    key: String(p.year),
                    cells: [
                      p.year,
                      exactValue(p.value, fig.unit),
                      changeCell(fig.points[i - 1], p, fig.unit),
                    ],
                  }))
                  .reverse()}
              />
            }
          >
            {gaps && (
              <p className="axis-label">Gaps mark years without a published value.</p>
            )}
            <p className="axis-label">
              {fig.unit?.name_en} · {fig.points[0].year}–{last!.year}
            </p>
            {id === "cpi_inflation_annual" ? (
              <Columns
                points={fig.points}
                unit={fig.unit}
                label={ind.name_en}
                color={accent}
                height={260}
              />
            ) : (
              <LineCard
                points={fig.points}
                unit={fig.unit}
                label={ind.name_en}
                color={accent}
                height={260}
              />
            )}
          </ChartFrame>
          <p className="chart-guide">
            Select a year on the chart or use the arrow keys to see its value.
          </p>
          <ShareChart
            title={ind.name_en}
            source={`${producerName} · Nepal · ${fig.unit?.name_en}`}
            series={id === "cpi_inflation_annual" ? "columns" : "line"}
            rows={fig.points.map((p) => ({
              label: String(p.year),
              value: p.value,
              text: exactValue(p.value, fig.unit),
            }))}
          />
        </Section>
      )}

      {/* -------------------------------------------------- subnational */}
      {kind === "subnational" && map && mapMetrics && (
        <Section
          id="districts"
          title={share ? measure + " by district" : "By district"}
          sub={
            districtsHigh && districtsLow
              ? percent
                ? `${districtsHigh.place.name_en} is ${(
                    districtsHigh.value - districtsLow.value
                  ).toFixed(1)} percentage points above ${districtsLow.place.name_en}.${
                    share
                      ? " Shares are based on " + share.base + " in each district."
                      : ""
                  }`
                : `${districtsHigh.place.name_en} has the largest count and ${districtsLow.place.name_en} the smallest in the ${censusWhen}.`
              : undefined
          }
        >
          <ProvinceExplorer
            features={map.features}
            metrics={mapMetrics}
            rows={districts.map((d) => ({
              placeId: d.place_id,
              name: d.name_en,
              nameNe: d.name_ne,
              href: hrefOf(d, byId),
            }))}
            width={map.width}
            height={map.height}
            noun="districts"
            bins="quantile"
            source={`${districtSource}, ${censusWhen}`}
            getData={{
              [id]: getDataFor(id, "district", {
                chartShowsAll: true,
                breakdown: !!share,
              }),
            }}
            styles={Object.fromEntries(
              mapMetrics.map((m) => [
                m.id,
                { accent, ramp: topicRamp(topic?.slug), topic: topic?.slug ?? "" },
              ]),
            )}
          />
          {id === "population" && country && (
            <ResidenceNote place={country} mode="districts" className="mt-4" />
          )}
        </Section>
      )}

      {kind === "subnational" && (
        <ProvinceBars
          {...prop}
          label={measure}
          percent={percent}
          share={!!share}
          rows={provinceCmp.rows.map((r) => ({
            label: r.place.name_en,
            value: r.value,
            text: exactValue(r.value, provinceCmp.unit),
          }))}
        />
      )}
      {kind === "subnational" && (
        <SexComparison
          {...prop}
          share={share}
          places={provinceCmp.rows.map((r) => r.place)}
        />
      )}
      {id === "population" && <PopulationAge pop={ctx.pop} accent={accent} />}
      {kind === "subnational" && groups.length > 0 && domain && (
        <details className="indicator-more">
          <summary>
            Explore all {allLocal.length} {levelNoun}
          </summary>
          <Section
            id="within"
            title="Within each province"
            sub={`Each dot is one of ${allLocal.length} ${levelNoun}, on one scale. Provinces are ordered by their own figure.`}
          >
            <ChartFrame
              title={`${measure}, every ${
                levelNoun === "districts" ? "district" : "local government"
              }`}
              accent={accent}
              source={`${districtSource}, ${censusWhen}`}
              status={percent ? "Census share" : "Census count"}
              finding={`The middle half of ${levelNoun} falls between ${exactValue(
                quartile(0.25),
                districtCmp.unit,
              )} and ${exactValue(quartile(0.75), districtCmp.unit)}.`}
              about={aboutText(ind, unit)}
              getData={getDataFor(
                id,
                levelNoun === "districts" ? "district" : "local",
                {
                  breakdown: !!share,
                  chartShowsAll: true,
                },
              )}
              table={
                <KitTable
                  caption={`${measure} across the ${levelNoun} of each province`}
                  columns={[
                    { label: "Province" },
                    { label: "Province figure", numeric: true },
                    { label: "Lowest", numeric: true },
                    { label: "Median", numeric: true },
                    { label: "Highest", numeric: true },
                  ]}
                  rows={groups.map((g) => {
                    const vs = g.points.map((p) => p.value);
                    return {
                      key: g.province.place_id,
                      cells: [
                        g.province.name_en,
                        g.value !== undefined
                          ? exactValue(g.value, districtCmp.unit)
                          : "–",
                        exactValue(Math.min(...vs), districtCmp.unit),
                        exactValue(median(vs), districtCmp.unit),
                        exactValue(Math.max(...vs), districtCmp.unit),
                      ],
                    };
                  })}
                />
              }
            >
              <StripGroup>
                <ul className="m-0 list-none space-y-2 p-0">
                  {groups.map((g, gi) => (
                    <li
                      key={g.province.place_id}
                      className="border-line grid items-center gap-x-6 border-b pb-2 last:border-0 md:grid-cols-[14rem_minmax(0,1fr)]"
                    >
                      <div className="flex items-baseline justify-between gap-3 md:block">
                        <a href={g.href} className="text-ink text-[14px] font-medium">
                          {g.province.name_en}
                        </a>
                        <div className="text-ink-faint text-[12px]">
                          {g.value !== undefined && (
                            <span className="text-ink-soft tabular font-semibold">
                              {exactValue(g.value, districtCmp.unit)}
                            </span>
                          )}{" "}
                          · {g.points.length} {levelNoun}
                        </div>
                      </div>
                      <DotStrip
                        points={g.points}
                        unit={districtCmp.unit}
                        accent={accent}
                        label={`${measure}, ${g.province.name_en}`}
                        noun={levelNoun}
                        scale={logScale ? "log" : "linear"}
                        domain={domain}
                        showMarkLabels={gi === 0}
                        showAxis={gi === groups.length - 1}
                        height={30}
                        marks={
                          (share || !ind.is_additive) && fig
                            ? [{ label: "Nepal", value: share?.share ?? fig.value }]
                            : []
                        }
                      />
                    </li>
                  ))}
                </ul>
              </StripGroup>
            </ChartFrame>
          </Section>
        </details>
      )}

      {/* ------------------------------------------------- distribution */}
      {kind === "distribution" && parties.length > 0 && (
        <Section id="parties" title="By party">
          <ChartFrame
            title={`${ind.name_en}, by party`}
            finding={answer ?? undefined}
            accent={accent}
            source="Election Commission Nepal"
            status="Election result"
            getData={getDataFor(id, "country", { breakdown: true })}
            about={`${aboutText(
              ind,
              unit,
            )} These are parts, not a total: each party's figure is its own result.`}
            table={
              <KitTable
                caption={`${ind.name_en}, by party`}
                columns={[{ label: "Party" }, { label: ind.name_en, numeric: true }]}
                rows={parties.map((p) => ({
                  key: p.partyId,
                  cells: [
                    <span key="n" {...scriptAttrs(p.name)}>
                      {p.name}
                    </span>,
                    formatWithUnit(p.value, unit),
                  ],
                }))}
              />
            }
          >
            {id === "hor_fptp_seats_won" ? (
              <SeatGrid
                caption={`${ind.name_en}, by party`}
                color={accent}
                parties={parties.map((p) => ({
                  id: p.partyId,
                  name: p.name,
                  seats: p.value,
                }))}
              />
            ) : (
              <div className="max-w-2xl">
                <RankList
                  rows={parties.map((p) => ({
                    id: p.partyId,
                    name: p.name,
                    value: p.value,
                  }))}
                  unit={unit}
                  accent={accent}
                  focusId={parties[0].partyId}
                  label={`${ind.name_en}, by party`}
                  limit={10}
                />
              </div>
            )}
          </ChartFrame>
          <ShareChart
            title={ind.name_en}
            source={`Election Commission Nepal · ${headline?.period} · Leading parties`}
            rows={parties.slice(0, 8).map((p) => ({
              label: p.name,
              value: p.value,
              text: formatWithUnit(p.value, unit),
            }))}
          />
        </Section>
      )}

      {/* ---------------------------------------------- about the measure */}

      {/* ------------------------------------------------------ related */}
      {related.length > 0 && topic && (
        <Section
          id="related"
          title={`More in ${topic.name_en}`}
          link={{ href: `/topics/${topic.slug}/`, label: topic.name_en }}
        >
          <MeasureList
            items={related}
            accent={accent}
            label={`Other indicators in ${topic.name_en}`}
          />
        </Section>
      )}

      <details className="indicator-more" id="about">
        <summary>Sources and methodology</summary>
        <div className="methods">
          <p>{ind.definition}</p>
          <dl className="grid max-w-3xl gap-x-10 gap-y-5 text-[14px] sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-ink-faint">Unit</dt>
            <dd className="text-ink m-0">{unit?.name_en ?? "Not stated"}</dd>
            <dt className="text-ink-faint">Adding up</dt>
            <dd className="text-ink m-0">
              {isText
                ? "A name, not a number. It has no total, average or rate."
                : byConstituency && ind.is_additive
                  ? "Values add up across constituencies to Nepal. Constituencies do not nest in provinces, districts or local governments."
                  : ind.is_additive
                    ? "Values add up: districts sum to their province, provinces to Nepal."
                    : "A rate or ratio. Summing it, or averaging it without weights, gives a wrong answer."}
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">
              {kind === "subnational"
                ? `Nepal, 7 provinces, ${districtCmp.rows.length} districts${
                    local?.level === "local"
                      ? `, ${allLocal.length} local governments`
                      : ""
                  }.`
                : kind === "distribution"
                  ? "Nepal, by party."
                  : byConstituency
                    ? "Each of the 165 House of Representatives constituencies. Constituencies are drawn from wards and do not line up with provinces, districts or local governments, so they are not shown on place pages or maps here."
                    : "Nepal as a whole. The source publishes no provincial or district breakdown."}
            </dd>
            {byConstituency && (
              <>
                <dt className="text-ink-faint">Seat results</dt>
                <dd className="text-ink m-0">
                  Every seat&rsquo;s result is in the published data, on the{" "}
                  <Link href="/datasets/">datasets page</Link>.
                </dd>
              </>
            )}
            {ind.notes && (
              <>
                <dt className="text-ink-faint">Notes</dt>
                <dd className="text-ink-soft m-0 max-w-prose">{ind.notes}</dd>
              </>
            )}
            {(fig?.source || producer) && (
              <>
                <dt className="text-ink-faint">Source</dt>
                <dd className="text-ink m-0">
                  {fig?.source ? (
                    <>
                      <a
                        href={fig.source.url}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {fig.source.publisher}
                      </a>
                      {fig.source.acquiredIndirectly &&
                        ` (via ${fig.source.acquiredFrom})`}
                    </>
                  ) : (
                    producer && (
                      <>
                        <a
                          href={producer.url}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          {producer.publisher}
                        </a>
                        {producer.acquired_indirectly &&
                          ` (via ${producer.acquired_from})`}
                      </>
                    )
                  )}
                </dd>
              </>
            )}
          </dl>
          <SourceNote sources={sources} />
        </div>
      </details>
    </div>
  );
}

function aboutText(ind: Indicator, unit?: { name_en: string }) {
  const parts = [ind.definition, unit ? `Unit: ${unit.name_en}.` : null];
  return parts.filter(Boolean).join(" ");
}
