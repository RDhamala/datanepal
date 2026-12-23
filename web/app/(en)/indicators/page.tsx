import { breakdowns, censusShare } from "@/lib/breakdowns";
import type { Metadata } from "next";
import {
  budgetFor,
  budgetObservations,
  country,
  distributionsFor,
  formatWithUnit,
  numericAt,
  gdpFor,
  gdpObservations,
  disasterObservations,
  disastersFor,
  povertyFor,
  povertyObservations,
  healthObservations,
  rainfallFor,
  foodPriceObservations,
  allPlaces,
  rainfallObservations,
  fiscalObservations,
  indicatorSlug,
  indicators,
  nationalHeadline,
  observations,
  placeProfile,
  populationOf,
  producerOf,
  seriesFor,
  topics,
  units,
} from "@/lib/data";
import {
  IndicatorIndex,
  type IndicatorRow,
  type TopicOption,
} from "@/components/IndicatorIndex";
import { coverageByIndicator } from "@/lib/coverage";
import { nationalContext } from "@/lib/indicator";
import { ATTRIBUTION_UNAVAILABLE } from "@/lib/phrases";

export const metadata: Metadata = {
  title: "Indicators",
  description:
    "Every statistic published by DataNepal, with its latest value and source.",
};

/*
  Indicators index: what each statistic currently says, not what it is defined as.

  The old version was a definition list — name, unit, definition text. That is
  reference documentation, and it made the page useless for the actual question
  a visitor arrives with: what is the number, for when, and where is it from.

  So each row now carries the latest national value, its reference period, a
  trend where a series exists, the geographic depth available, and the publisher.
  The definition stays, below, because it still matters — it just is not the
  headline.
*/

export default async function IndicatorsIndex() {
  const [inds, allTopics, us, np, obs, everywhere] = await Promise.all([
    indicators(),
    topics(),
    units(),
    country(),
    observations(),
    // Market towns are places too, but not in places().
    allPlaces(),
  ]);
  const unitOf = (id: string) => us.find((u) => u.unit_id === id);
  const series = np ? await seriesFor(np) : [];
  const pop = np ? await populationOf(np) : null;
  const profile = np ? await placeProfile(np) : [];
  // Indicators with no aggregate -- seats by party today, budget by ministry
  // later. Without this the row printed whichever component part sorted
  // first, as a national figure.
  const distributions = np ? await distributionsFor(np.place_id) : [];
  // Fiscal years are held from observations(); the budget and provincial
  // GDP each bring their own.
  const budget = np ? await budgetFor(np.place_id) : null;
  const gdp = np ? await gdpFor(np.place_id) : null;
  const { fiscal, health } = await nationalContext();

  /*
    Coverage comes from lib/coverage now, not from a scan written here.

    This page had its own DEPTH ladder and its own rank() -- a second
    implementation of "how far down does this indicator go", with its own
    vocabulary ("To local unit" against the shared "To local government").
    Two derivations of the same fact drift, and this one was about to become
    a filter rather than a caption, which is a worse thing to be wrong about.
  */
  const byTopic = new Map<string, typeof inds>();
  for (const i of inds) {
    byTopic.set(i.topic_id, [...(byTopic.get(i.topic_id) ?? []), i]);
  }

  const records = [
    ...obs,
    ...(await budgetObservations()),
    ...(await gdpObservations()),
    ...(await povertyObservations()),
    ...(await healthObservations()),
    ...(await disasterObservations()),
    ...(await foodPriceObservations()),
    ...(await rainfallObservations()),
    ...(await fiscalObservations()),
  ];
  const coverage = coverageByIndicator(records, everywhere);
  const levels = new Map<string, Set<string>>();
  const geo = new Map(everywhere.map((p) => [p.place_id, p]));
  for (const row of records) {
    if (row.value_numeric === null && row.value_text === null) continue;
    const p = row.place_id ? geo.get(row.place_id) : undefined;
    const level =
      p?.place_type === "electoral_constituency"
        ? "constituency"
        : p?.place_type === "market"
          ? "market"
          : ["national", "province", "district", "local"][p?.admin_level ?? 0];
    const found = levels.get(row.indicator_id) ?? new Set<string>();
    found.add(level);
    levels.set(row.indicator_id, found);
  }

  const [poverty, disasters, rainfall] = np
    ? await Promise.all([
        povertyFor(np.place_id),
        disastersFor(np.place_id),
        rainfallFor(np.place_id),
      ])
    : [];

  const rows: IndicatorRow[] = inds.map((i) => {
    const h = nationalHeadline(i.indicator_id, {
      pop,
      series,
      profile,
      units: us,
      distributions,
      budget,
      gdp,
      poverty,
      disasters,
      rainfall,
      fiscal,
      health,
    });
    const c = coverage.get(i.indicator_id);
    const part =
      np && h && breakdowns[i.indicator_id]
        ? censusShare(
            i.indicator_id,
            numericAt(obs, np.place_id, i.indicator_id),
            Number(h.period),
          )
        : null;
    return {
      id: i.indicator_id,
      slug: indicatorSlug(i.indicator_id),
      name: i.name_en,
      nameNe: i.name_ne,
      definition: i.definition,
      unitName: part?.label ?? unitOf(i.default_unit_id)?.name_en ?? null,
      additive: i.is_additive,
      /*
        The producer of the figure shown, resolved from the observation that
        supplied it -- not a table of indicator names typed here, which had
        population as UNFPA while the figure beside it was NSO's census.
        A figure whose dataset cannot be resolved says so; no figure, no
        credit.
      */
      publisher: h
        ? (producerOf(h.datasetId)?.publisher ?? ATTRIBUTION_UNAVAILABLE)
        : null,
      topicId: i.topic_id,
      levels: Array.from(levels.get(i.indicator_id) ?? []),
      coverageLabel: c?.label ?? "National",
      coverageLevel: c?.level ?? "national",
      hasTimeSeries: c?.hasTimeSeries ?? false,
      value: h
        ? {
            text: part?.text ?? formatWithUnit(h.value, h.unit),
            period: h.period,
            status: h.status,
          }
        : null,
      leading: h?.leading
        ? { memberName: h.leading.memberName, memberCount: h.leading.memberCount }
        : null,
      points: h ? h.points.map((pt) => ({ year: pt.year, value: pt.value })) : [],
      /*
        The years this measure actually covers, so the index can show at a
        glance which series run for decades and which are a single census.
        Null where there is one period or none -- a span of one year drawn as
        a bar reads as a short trend rather than as a snapshot.
      */
      span:
        h && h.points.length >= 2
          ? { from: h.points[0].year, to: h.points[h.points.length - 1].year }
          : null,
    };
  });

  const topicOptions: TopicOption[] = allTopics
    .filter((t) => byTopic.has(t.topic_id))
    .map((t) => ({
      id: t.topic_id,
      slug: t.slug,
      name: t.name_en,
      nameNe: t.name_ne,
    }));

  const local = rows.filter((r) => r.levels?.includes("local")).length;

  return (
    <>
      <p className="sr-only">
        {inds.length} indicators across {topicOptions.length} topics. {local} cover
        local governments.
      </p>

      {/*
        No Suspense boundary. It was here for useSearchParams, and in a static
        export that combination writes the fallback to the HTML file rather
        than the list -- which shipped an Indicators page with no indicators
        in it for crawlers and for anyone with JavaScript off. The component
        reads the address after mount instead.
      */}
      <IndicatorIndex rows={rows} topics={topicOptions} />
    </>
  );
}
