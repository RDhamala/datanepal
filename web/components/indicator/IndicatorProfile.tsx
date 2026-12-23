import { ValueBars } from "./ValueBars";
import { breakdowns, censusShare } from "@/lib/breakdowns";
import { Categories, PopulationAge, SexComparison } from "./CensusCharts";
import { GroupMeasures, type GroupPlace } from "./GroupMeasures";
import { ProvinceBars } from "./ProvinceCharts";
import { ShareChart } from "./ShareChart";
import { ConstituencyFinder } from "@/components/topic/ConstituencyFinder";
import { finderRow } from "@/components/topic/ElectionDashboard";
import Link from "@/components/kit/Link";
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
  compositionFor,
  type Indicator,
  type Place,
} from "@/lib/data";
import { ATTRIBUTION_UNAVAILABLE } from "@/lib/phrases";
import { hrefOf, nationalFigures } from "@/lib/editorial";
import { formatNumber, formatWithUnit } from "@/lib/format";
import { scriptAttrs } from "@/lib/lang";
import { exactValue } from "@/lib/findings";
import { TrendExplorer } from "./TrendExplorer";
import {
  headlineOf,
  localGroupsOf,
  nationalContext,
  sourcesOfIndicator,
} from "@/lib/indicator";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { DotStrip, StripGroup } from "@/components/kit/DotStrip";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { RankList } from "@/components/kit/RankList";
import { Section } from "@/components/kit/Section";
import { QuickStat } from "@/components/kit/Stats";
import { readerBlue, readerRamp } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { Seats } from "@/components/reader/Seats";
import { SourceNote } from "@/components/ui";
import { ResidenceNote } from "@/components/place/ResidenceNote";

// Use short explanations up front and retain the publisher's full definition
// in Sources and methodology.
const introductions: Partial<Record<string, string>> = {
  literacy_rate: "Share of people aged five and older who can read and write.",
  population: "The census counts residents. Figures for later years are projections.",
  absent_population_abroad:
    "People living abroad on census day whose households in Nepal reported them as members.",
  hor_fptp_elected_member:
    "Search by place, elected member or party to see who won each of the 165 seats in 2026.",
  hor_fptp_votes_received:
    "Search the 165 constituencies to compare the winning vote count and margin in the 2026 election.",
  hor_pr_vote_share_pct:
    "Each party’s share of the national proportional vote in the 2026 House of Representatives election.",
  hor_pr_votes_received:
    "Votes for each party on the proportional ballot in Nepal’s 2026 election.",
  hor_fptp_seats_won:
    "How Nepal’s 165 directly elected seats were divided among parties and independents in 2026.",
  maternal_mortality_ratio:
    "Estimated pregnancy-related deaths during pregnancy or within 42 days of its end, per 100,000 live births.",
  life_expectancy_at_birth:
    "How long a newborn would live if current death rates at each age stayed the same.",
};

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
  const accent = readerBlue;
  // ProvinceExplorer uses five quantile bins. Retain both ends of the scale.
  const quantileRamp = [0, 2, 3, 4, 6].map((i) => readerRamp[i]);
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
  const sourceLine = producerName ?? ATTRIBUTION_UNAVAILABLE;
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
  // Where no one category can stand for the topic, readers pick it, and every
  // place carries all of them.
  const pick = breakdown?.pick;
  const composition =
    pick && country ? await compositionFor(country, id, breakdown.dimension) : null;
  const members = (composition?.slices ?? [])
    .filter((m) => m.id !== pick?.residual)
    .sort((a, b) => b.value - a.value);
  const groupPlace = (p: Place): GroupPlace => {
    const rows = numericAt(obs, p.place_id, id);
    const read = (sex: "all" | "female") => {
      const whole = censusShare(id, rows, year, sex, "all");
      const counts = members.map(
        (m) => censusShare(id, rows, year, sex, m.id)?.count ?? null,
      );
      if (!whole || (!pick?.absent && counts.includes(null)))
        throw new Error("Incomplete " + id + " at " + p.place_id);
      return { total: whole.total, counts };
    };
    const everyone = read("all"),
      women = read("female");
    return {
      id: p.place_id,
      name: p.name_en,
      total: everyone.total,
      women: women.total,
      counts: everyone.counts,
      womenCounts: women.counts,
    };
  };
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
  /* The World Bank's current release omits Nepal's 2017-2025 calendar-year
     CPI and DataNepal keeps the figures it published earlier. Which years are
     retained is not recorded per observation, so the page states the
     catalogue's own caveat rather than marking individual points. */
  const retainedNote =
    ind.indicator_id === "cpi_inflation_annual"
      ? sources.flatMap((s) => s.caveats).find((c) => /inflation/i.test(c))
      : undefined;
  const censusProps = { id, year, accent, source: districtSource };
  const statusWord = fig ? STATUS_WORD[fig.rawStatus] : "";

  return (
    <div
      className="indicator-story"
      style={{ "--story-accent": accent } as React.CSSProperties}
    >
      <PageHead
        crumbs={[
          { name: "Indicators", href: "/indicators/" },
          ...(topic ? [{ name: topic.name_en, href: `/topics/${topic.slug}/` }] : []),
        ]}
        eyebrow={{ label: "Indicator · Nepal" }}
        title={share?.heading ?? ind.name_en}
        lede={share?.intro ?? introductions[id] ?? ind.definition}
      />

      {/* ------------------------------------------------------- answer */}
      {kind === "subnational" && (
        <section aria-labelledby="answer">
          <h2 id="answer" className="sr-only">
            Latest figure
          </h2>
          {share && !pick && (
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
      {kind === "subnational" && (
        <nav className="dn-indicator-nav" aria-label="On this page">
          <span>On this page</span>
          <a href={pick ? "#categories" : "#answer"}>National view</a>
          {map && mapMetrics && <a href="#districts">Rankings</a>}
          <a href="#about">Source and definition</a>
          <Link href={"/compare/?m=" + encodeURIComponent(id)}>Compare places →</Link>
        </nav>
      )}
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
          <ShareChart />
        </Section>
      )}

      {/* ------------------------------------------------------- series */}
      {kind === "series" && fig && (
        <Section id="trend" title="National trend">
          <TrendExplorer
            id={id}
            title={ind.name_en}
            unit={fig.unit}
            history={fig.points}
            status={fig.rawStatus}
            sourceLine={sourceLine}
            about={aboutText(ind, unit)}
            accent={accent}
          />
        </Section>
      )}

      {/* -------------------------------------------------- subnational */}
      {pick && share && country && map && (
        <>
          <Categories {...censusProps} share={share} place={country} />
          <GroupMeasures
            {...censusProps}
            group={pick.group}
            prefix={pick.label}
            absent={pick.absent}
            base={share.base}
            members={members.map((m) => ({ id: m.id, name: m.label }))}
            nepal={groupPlace(country)}
            provinces={all.filter((p) => p.place_type === "province").map(groupPlace)}
            districts={districts.map((d) => ({
              ...groupPlace(d),
              nameNe: d.name_ne,
              href: hrefOf(d, byId),
            }))}
            map={{
              features: map.features,
              groups: map.groups,
              width: map.width,
              height: map.height,
            }}
            unit={districtCmp.unit}
            ramp={quantileRamp}
            topic={topic?.slug ?? ""}
          />
        </>
      )}
      {kind === "subnational" && !pick && map && mapMetrics && (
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
            groups={map.groups}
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
            styles={Object.fromEntries(
              mapMetrics.map((m) => [
                m.id,
                { accent, ramp: quantileRamp, topic: topic?.slug ?? "" },
              ]),
            )}
          />
          {id === "population" && country && (
            <ResidenceNote place={country} mode="districts" className="mt-4" />
          )}
        </Section>
      )}

      {kind === "subnational" && !pick && (
        <ProvinceBars
          {...censusProps}
          label={measure}
          percent={percent}
          share={!!share}
          nepal={percent ? (share?.share ?? fig?.value) : undefined}
          rows={provinceCmp.rows.map((r) => ({
            id: r.place.place_id,
            label: r.place.name_en,
            value: r.value,
            text: exactValue(r.value, provinceCmp.unit),
          }))}
        />
      )}
      {/* What the national figure is made of comes after where it differs:
          the district map is the view only this site offers, and leading
          with a national composition put it on the fifth screen of a phone
          (UI improvement plan P3). */}
      {share && !pick && country && (
        <Categories {...censusProps} share={share} place={country} />
      )}
      {kind === "subnational" && !pick && (
        <SexComparison
          {...censusProps}
          share={share}
          places={provinceCmp.rows.map((r) => r.place)}
        />
      )}
      {id === "population" && <PopulationAge pop={ctx.pop} accent={accent} />}
      {kind === "subnational" && !pick && groups.length > 0 && domain && (
        <details className="indicator-more">
          <summary>
            Explore all {allLocal.length} {levelNoun}
          </summary>
          <Section
            id="within"
            title="Within each province"
            sub={`Each dot is one of ${allLocal.length} ${levelNoun}, on one scale. Provinces are ordered by their own figure.`}
          >
            {levelNoun !== "districts" &&
              [
                "population",
                "households",
                "population_5plus",
                "literate_population",
                "literacy_rate",
                "population_by_disability",
                "population_by_education_level",
                "population_by_economic_activity",
                "households_by_size",
              ].includes(id) && (
                <p className="text-ink-soft mb-4 text-[14px]">
                  Local figures cover private households. District, provincial and
                  national figures also include institutions.
                </p>
              )}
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
                        <a
                          href={g.href}
                          className="hit text-ink text-[14px] font-medium"
                        >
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
              <div className="dn-chart">
                <Seats
                  e={{
                    members: parties.map((p) => ({ memberId: p.partyId, ...p })),
                  }}
                />
              </div>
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
          <ShareChart />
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
          {share && (
            <p>
              Comparisons show the {pick ? "chosen" : "highlighted"} category as a share
              of each place’s total.
            </p>
          )}
          {percent && (
            <p>Gaps are calculated before rounding the displayed percentages.</p>
          )}
          <p>{ind.definition}</p>
          <dl className="grid max-w-3xl gap-x-10 gap-y-5 text-[14px] sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-ink-faint">Unit</dt>
            <dd className="text-ink m-0">
              {share ? "Percentage and count" : (unit?.name_en ?? "Not stated")}
            </dd>
            <dt className="text-ink-faint">Adding up</dt>
            <dd className="text-ink m-0">
              {share?.dimension === "household_facility"
                ? "Compare each item separately. A household can own several items."
                : share
                  ? "Add category counts and divide by the combined population or household total to compare areas. Percentages cannot be added."
                  : isText
                    ? "This measure records the elected member’s name."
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
            {ind.notes && (
              <>
                <dt className="text-ink-faint">Notes</dt>
                <dd className="text-ink-soft m-0 max-w-prose">{ind.notes}</dd>
              </>
            )}
            {retainedNote && (
              <>
                <dt className="text-ink-faint">Recent years</dt>
                <dd className="text-ink-soft m-0 max-w-prose">{retainedNote}</dd>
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
