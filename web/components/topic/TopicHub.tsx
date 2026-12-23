import { breakdowns, censusShare } from "@/lib/breakdowns";
import { ATTRIBUTION_UNAVAILABLE } from "@/lib/phrases";
import {
  indicatorSlug,
  numericAt,
  observations,
  indicatorsOfTopic,
  metricMapFor,
  partyResultsFor,
  PARTITION_INDICATORS,
  placeProfile,
  places,
  provinces,
  type Topic,
} from "@/lib/data";
import { hrefOf, nationalFigures } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import {
  baseline,
  changeCell,
  changeHeading,
  exactValue,
  movement,
  tenYearBase,
  trendFinding,
} from "@/lib/findings";
import { headlineOf, nationalContext, sourcesOfIndicator } from "@/lib/indicator";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { SectionTabs } from "@/components/kit/PlaceNav";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { GdpSection } from "@/components/economy/GdpSection";
import { HealthFacilitiesSection } from "@/components/health/HealthSection";
import { FoodPriceSection } from "@/components/economy/FoodPriceSection";
import { PovertySection } from "@/components/economy/PovertySection";
import { DisasterSection } from "@/components/environment/DisasterSection";
import { RainfallSection } from "@/components/environment/RainfallSection";
import { FiscalSeriesSection } from "@/components/economy/FiscalSeries";
import { TradeSection } from "@/components/economy/Trade";
import { ElectionDashboard } from "@/components/topic/ElectionDashboard";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { PopulationPyramid } from "@/components/PopulationPyramid";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { Seats } from "@/components/reader/Seats";
import { Timeline } from "@/components/reader/time";
import { SourceNote } from "@/components/ui";
import "@/app/(en)/charts.css";

/*
  Topic hub, Phase 3 of the December 2026 UI plan.

  The topic's colour and name, its headline figures, one lead chart for the
  topic's most important measure, then every indicator in the topic as a
  ruled row with its sparkline. Topics whose census measures reach every
  district lead with the district map, and a national series follows it as
  the second module where the topic has one (UI improvement plan P2). World
  Bank topics lead with a line; Elections leads with the seats.

  What varies between topics is configuration, not layout.
*/

type View = {
  /** The figure the hub leads with. Stated, so ingestion order cannot change it. */
  headline: string;
  /** Census measures for the district map's tabs. A census breakdown is
   *  mapped as the share it names (lib/breakdowns), not as its base. */
  map?: string[];
  /** The national series drawn as a line. Without a map it defaults to the
   *  headline; with one, the map leads and this line is the second module. */
  trend?: string;
  /** Where a national series and a census measure answer near the same
   *  question, the sentence that says why their figures differ. */
  differ?: { census: string; why: string };
  pyramid?: boolean;
  literacyBySex?: boolean;
  seats?: string;
  /** The full national result below the seat grid: parties, provinces, constituencies. */
  election?: boolean;
  /** Provincial GDP, from gdpFor: the one economy measure below national level. */
  gdp?: boolean;
  /** Poverty estimates with their ranges, from povertyFor. */
  poverty?: boolean;
  /** Registered health facilities, from healthFor. */
  facilities?: boolean;
  /** Recorded disasters, from disastersFor. */
  disasters?: boolean;
  /** Exports and imports by kind of goods, from tradeSplitFor. */
  trade?: boolean;
  /** Food prices by market town, from lib/food-prices. */
  prices?: boolean;
  /** Rainfall by district and year, from rainfallFor. */
  rainfall?: boolean;
  /** National fiscal-year series drawn beside each other, from fiscalSeriesFor.
   *  Never on the axis of a calendar-year series. */
  fiscal?: { charts: { id: string; title: string }[]; title: string; sub: string };
};

const VIEW: Record<string, View> = {
  population: {
    headline: "population",
    map: ["population", "households"],
    pyramid: true,
  },
  education: { headline: "literacy_rate", map: ["literacy_rate"], literacyBySex: true },
  health: { headline: "life_expectancy_at_birth", facilities: true },
  agriculture: { headline: "agriculture_value_added_pct_gdp" },
  infrastructure: {
    headline: "electricity_access_pct",
    map: [
      "households_by_lighting",
      "households_by_drinking_water",
      "households_by_toilet",
      "households_by_facility",
    ],
    trend: "electricity_access_pct",
    differ: {
      census: "households_by_lighting",
      why: "the first is the World Bank's modelled share of people with access to electricity; the second is the census count of private households whose main source of light is electricity, so a household lit mainly by solar is not in it",
    },
  },
  environment: { headline: "protected_areas_pct", disasters: true, rainfall: true },
  labour: {
    headline: "unemployment_rate",
    map: [
      "population_by_economic_activity",
      "population_by_industry",
      "absent_population_by_reason",
    ],
    trend: "unemployment_rate",
  },
  government: { headline: "government_revenue_pct_gdp" },
  economy: {
    headline: "gdp_per_capita_usd",
    gdp: true,
    poverty: true,
    trade: true,
    prices: true,
    fiscal: {
      charts: [
        { id: "gdp_growth_real", title: "Real GDP growth" },
        { id: "current_account_balance_pct_gdp", title: "Current account balance" },
      ],
      title: "Growth and the external balance",
      sub: "Real growth from NSO's national accounts, and the current account from NRB's balance of payments, as ADB's Key Indicators Database compiles them. By fiscal year, mid-July to mid-July.",
    },
  },
  elections: {
    headline: "hor_fptp_seats_won",
    seats: "hor_fptp_seats_won",
    election: true,
  },
};

export async function TopicHub({ topic: t }: { topic: Topic }) {
  const view: View = VIEW[t.slug] ?? { headline: "" };
  const [inds, all, ctx] = await Promise.all([
    indicatorsOfTopic(t.topic_id),
    places(),
    nationalContext(),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const ids = inds.map((i) => i.indicator_id);
  const ordered = [
    ...ids.filter((id) => id === view.headline),
    ...ids.filter((id) => id !== view.headline),
  ];

  const [figures, { sources }] = await Promise.all([
    nationalFigures(ordered),
    sourcesOfIndicator(ids),
  ]);
  const figById = new Map(figures.map((f) => [f.indicatorId, f]));
  const lead = figById.get(view.headline) ?? figures[0];

  /* -------------------------------------------------- every indicator */
  const obs = await observations();
  const items: MeasureItem[] = await Promise.all(
    ordered.map(async (id) => {
      const ind = inds.find((i) => i.indicator_id === id)!;
      const h = await headlineOf(id);
      const share =
        ctx.np && h && breakdowns[id]
          ? censusShare(id, numericAt(obs, ctx.np.place_id, id), Number(h.period))
          : null;
      const f = figById.get(id);
      const base = f && f.points.length >= 3 ? tenYearBase(f.points) : undefined;
      const last = f?.points.at(-1);
      const earlier = base && last && baseline(base, last, f?.unit);
      return {
        id,
        name: ind.name_en,
        nameNe: ind.name_ne,
        note: share
          ? share.label
          : PARTITION_INDICATORS.has(id)
            ? "A breakdown: the figure is the table's total. Every place page shows the parts."
            : undefined,
        href: `/indicators/${indicatorSlug(id)}/`,
        value: share?.text ?? (h ? exactValue(h.value, h.unit) : undefined),
        when: h
          ? h.leading
            ? `Largest party, ${h.period}`
            : f?.points.length
              ? h.period
              : h.status === "allocation"
                ? `${h.period} allocation`
                : h.status
                  ? `${h.period} · ${h.status}`
                  : h.period.startsWith("FY")
                    ? h.period
                    : `${h.period} census`
          : undefined,
        change:
          base && last && base.year !== last.year
            ? earlier
              ? `from ${earlier}`
              : `${movement(base.value, last.value, f!.unit)} on ${base.year}`
            : undefined,
        points: f?.points,
      };
    }),
  );

  /* ------------------------------------------------------ lead charts */
  const districts = all.filter((p) => p.place_type === "district");
  const map = view.map
    ? await metricMapFor(districts, view.map, { maxWidth: 840, maxHeight: 560 })
    : null;
  const mapLead = map?.metrics[0];
  const mapRanked = mapLead
    ? Object.entries(mapLead.values).sort((a, b) => b[1] - a[1])
    : [];

  const seats = view.seats ? await partyResultsFor(view.seats) : [];
  const totalSeats = seats.reduce((s, p) => s + p.value, 0);

  const pop = view.pyramid ? ctx.pop : null;
  const bandYear = pop ? (pop.bandPeriod ?? pop.period) : null;
  const bandIsProjection = pop?.bandPeriod != null && pop.bandPeriod !== pop.period;
  const under15 = pop
    ? pop.bands
        .filter((b) => /^(0|5|10)-/.test(b.band))
        .reduce((s, b) => s + b.female + b.male, 0)
    : 0;
  const bandTotal = pop ? pop.bands.reduce((s, b) => s + b.female + b.male, 0) : 0;

  const literacyGap = view.literacyBySex
    ? (
        await Promise.all(
          (await provinces()).map(async (p) => {
            const m = (await placeProfile(p))
              .flatMap((x) => x.metrics)
              .find((x) => x.indicatorId === "literacy_rate");
            const women = m?.bySex.find((b) => b.sex === "female")?.value;
            const men = m?.bySex.find((b) => b.sex === "male")?.value;
            return women !== undefined && men !== undefined
              ? { name: p.name_en, women, men }
              : null;
          }),
        )
      ).filter((r): r is NonNullable<typeof r> => r !== null)
    : [];
  const widest = [...literacyGap].sort(
    (a, b) => b.men - b.women - (a.men - a.women),
  )[0];
  /* Plain strings, so each drawing's aria-label can carry its finding too. */
  const under15Finding = bandTotal
    ? `${Math.round((under15 / bandTotal) * 100)} in every 100 people are under 15.`
    : undefined;
  const sexGapFinding =
    widest && literacyGap.every((r) => r.men > r.women)
      ? `Men are more literate than women in all ${literacyGap.length} provinces. The gap is widest in ${widest.name}, at ${(widest.men - widest.women).toFixed(1)} percentage points.`
      : undefined;

  const trend = view.trend ? figById.get(view.trend) : map ? undefined : lead;
  const seriesLead = !seats.length && trend && trend.points.length >= 3 ? trend : null;
  const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const differ = (() => {
    if (!view.differ || !seriesLead) return null;
    const census = items.find((i) => i.id === view.differ!.census);
    const last = seriesLead.points.at(-1)!;
    if (!census?.value) return null;
    return `${seriesLead.label} (${exactValue(last.value, seriesLead.unit)}, ${last.year}) and ${lowerFirst(census.note ?? census.name)} (${census.value}, ${census.when}) measure different things: ${view.differ.why}.`;
  })();

  /* ------------------------------------------------- section strip */
  // The same strip place pages carry, listing the sections this hub will
  // actually render, in render order. The election dashboard's four ids
  // belong to ElectionDashboard. Short hubs — a lead chart, the indicator
  // list and the sources line — don't get a strip: three stops is a table
  // of contents for a page that fits on two screens.
  const sections = [
    ...(map && mapLead ? [{ id: "districts", label: "By district" }] : []),
    ...(seats.length > 0 ? [{ id: "seats", label: "Seats" }] : []),
    ...(view.election
      ? [
          { id: "parties", label: "Parties" },
          { id: "provinces", label: "Provinces" },
          { id: "closest", label: "Closest races" },
          { id: "constituencies", label: "Constituencies" },
        ]
      : []),
    ...(view.gdp ? [{ id: "gdp", label: "GDP" }] : []),
    ...(view.poverty ? [{ id: "poverty", label: "Poverty" }] : []),
    ...(view.facilities ? [{ id: "facilities", label: "Facilities" }] : []),
    ...(view.disasters ? [{ id: "disasters", label: "Disasters" }] : []),
    ...(view.prices ? [{ id: "prices", label: "Food prices" }] : []),
    ...(view.rainfall ? [{ id: "rainfall", label: "Rainfall" }] : []),
    ...(view.fiscal ? [{ id: "fiscal", label: "Growth" }] : []),
    ...(view.trade ? [{ id: "trade", label: "Trade" }] : []),
    ...(seriesLead ? [{ id: "trend", label: "Over time" }] : []),
    ...(pop && pop.bands.length > 0 ? [{ id: "age", label: "Age and sex" }] : []),
    ...(literacyGap.length > 0 ? [{ id: "women-men", label: "Women and men" }] : []),
    { id: "indicators", label: "Indicators" },
    ...(sources.length > 0 ? [{ id: "sources", label: "Sources" }] : []),
  ];

  return (
    <div className="topic-hub space-y-16">
      <PageHead
        crumbs={[
          { name: "Nepal", href: "/" },
          { name: "Topics", href: "/indicators/" },
        ]}
        eyebrow={{ label: "Topic", accent: readerBlue }}
        title={t.name_en}
        titleNe={t.name_ne}
        lede={t.description}
      />

      {sections.length >= 4 && <SectionTabs sections={sections} />}

      {/* ---------------------------------------------- lead: district map */}
      {map && mapLead && (
        <Section
          id="districts"
          title="By district"
          sub={
            mapRanked.length > 1
              ? `${mapLead.label} runs from ${exactValue(mapRanked.at(-1)![1], mapLead.unit)} in ${byId.get(mapRanked.at(-1)![0])?.name_en} to ${exactValue(mapRanked[0][1], mapLead.unit)} in ${byId.get(mapRanked[0][0])?.name_en}. 2021 census.`
              : undefined
          }
        >
          <ProvinceExplorer
            features={map.features}
            groups={map.groups}
            metrics={map.metrics}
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
            styles={Object.fromEntries(
              map.metrics.map((m) => [m.id, { accent: readerBlue, ramp: fiveShades }]),
            )}
          />
        </Section>
      )}

      {/* --------------------------------------------- lead: seats by party */}
      {seats.length > 0 && (
        <Section id="seats" title="Seats by party">
          <ChartFrame
            title="Directly elected seats, House of Representatives"
            finding={`${seats[0].name} won ${seats[0].value} of ${totalSeats} seats.`}
            accent={readerBlue}
            source="Election Commission Nepal"
            status="Election result"
            about="First past the post seats only. One dot is one seat. Proportional seats are allocated separately."
            table={
              <KitTable
                caption="Seats won by party"
                columns={[{ label: "Party" }, { label: "Seats", numeric: true }]}
                rows={seats.map((p) => ({ key: p.partyId, cells: [p.name, p.value] }))}
              />
            }
          >
            <div className="dn-chart">
              <Seats
                e={{ members: seats.map((p) => ({ memberId: p.partyId, ...p })) }}
              />
            </div>
          </ChartFrame>
        </Section>
      )}

      {/* --------------------------------------- the full national result */}
      {view.election && <ElectionDashboard accent={readerBlue} />}

      {/* ------------------------------------------- lead: provincial GDP */}
      {view.gdp && <GdpSection />}

      {view.poverty && <PovertySection />}

      {view.facilities && <HealthFacilitiesSection />}
      {view.disasters && <DisasterSection />}
      {view.prices && <FoodPriceSection />}
      {view.rainfall && <RainfallSection />}

      {view.fiscal && <FiscalSeriesSection {...view.fiscal} />}

      {view.trade && <TradeSection />}

      {/* ---------------------------------------------- lead: national line */}
      {seriesLead && (
        <Section
          id="trend"
          title="Over time"
          link={{
            href: `/indicators/${indicatorSlug(seriesLead.indicatorId)}/`,
            label: seriesLead.label,
          }}
        >
          <ChartFrame
            title={`${seriesLead.label}, ${seriesLead.points[0].year} to ${seriesLead.points.at(-1)!.year}`}
            finding={trendFinding(
              seriesLead.indicatorId,
              seriesLead.points,
              seriesLead.unit,
            )}
            accent={readerBlue}
            source={seriesLead.source?.publisher ?? ATTRIBUTION_UNAVAILABLE}
            status={seriesLead.rawStatus === "estimate" ? "Estimate" : "Annual series"}
            about={seriesLead.definition ?? undefined}
            table={
              <KitTable
                caption={seriesLead.label}
                columns={[
                  { label: "Year" },
                  { label: seriesLead.label, numeric: true },
                  { label: changeHeading(seriesLead.unit), numeric: true },
                ]}
                rows={seriesLead.points
                  .map((p, i) => ({
                    key: String(p.year),
                    cells: [
                      p.year,
                      exactValue(p.value, seriesLead.unit),
                      changeCell(seriesLead.points[i - 1], p, seriesLead.unit),
                    ],
                  }))
                  .reverse()}
              />
            }
          >
            <div className="dn-chart">
              <Timeline
                name={seriesLead.label}
                style="line"
                status={seriesLead.rawStatus}
                points={seriesLead.points.map((p) => ({
                  ...p,
                  text: exactValue(p.value, seriesLead.unit),
                }))}
              />
            </div>
          </ChartFrame>
          {differ && (
            <p className="text-ink-soft mt-4 max-w-prose text-[14px]">{differ}</p>
          )}
        </Section>
      )}

      {/* ----------------------------------------- the topic's second chart */}
      {pop && pop.bands.length > 0 && (
        <Section id="age" title="Age and sex">
          <div className="max-w-3xl">
            <ChartFrame
              title="Population by age and sex"
              finding={under15Finding}
              accent={readerBlue}
              source={bandIsProjection ? "UNFPA" : "National Statistics Office"}
              status={
                bandIsProjection ? `${bandYear} projection` : `${bandYear} census`
              }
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
      )}

      {literacyGap.length > 0 && (
        <Section id="women-men" title="Women and men">
          <div className="max-w-3xl">
            <ChartFrame
              title="Literacy of women and men, by province"
              finding={sexGapFinding}
              accent={readerBlue}
              source="National Statistics Office"
              status="2021 census"
              about="Share of people aged 5 and over who can read and write. The gap is men minus women, in percentage points."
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
                finding={sexGapFinding}
              />
            </ChartFrame>
          </div>
        </Section>
      )}

      {/* ----------------------------------------------- every indicator */}
      <Section
        id="indicators"
        title={`${inds.length} ${inds.length === 1 ? "indicator" : "indicators"}`}
        link={{
          href: `/indicators/?topic=${t.topic_id}`,
          label: "In the indicators index",
        }}
      >
        <MeasureList
          items={items}
          accent={readerBlue}
          label={`Indicators in ${t.name_en}`}
        />
      </Section>

      {/* The strip's Sources stop. SourceNote renders its own <section>
          with no id, and place pages anchor their own Sources section, so
          the hub carries the anchor here rather than widening SourceNote. */}
      <div id="sources" className="scroll-mt-48 md:scroll-mt-32">
        <SourceNote sources={sources} />
      </div>
    </div>
  );
}
