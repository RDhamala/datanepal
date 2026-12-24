import { ShareChart } from "./ShareChart";
import {
  indicatorSlug,
  indicatorsOfTopic,
  topics,
  tradeSplitFor,
  type Indicator,
} from "@/lib/data";
import { exactValue } from "@/lib/findings";
import { introductionOf } from "@/lib/introductions";
import { headlineOf, sourcesOfIndicator } from "@/lib/indicator";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import {
  FiscalSeriesChart,
  fiscalChartData,
  fiscalSource,
} from "@/components/economy/FiscalSeries";
import { TradeGoodsChart, TradePartnersChart } from "@/components/economy/Trade";
import { YearToDateTable, yearToDateRows } from "@/components/economy/MonthlySeries";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for a national fiscal-year series (see
  nationalFiscalSeries in lib/data): fiscal-year CPI inflation, and the
  national accounts and external series ADB's KIDB compiles from NSO and NRB.

  Its own template for the reason the GDP and budget pages have theirs:
  IndicatorProfile reads a period as a calendar year and would caption
  FY 2081/82 as "2024". Every number here comes from fiscalSeriesFor, which
  labels the year with formatPeriod and carries each value's status.
*/

export async function FiscalSeriesProfile({
  indicator: ind,
}: {
  indicator: Indicator;
}) {
  const id = ind.indicator_id;
  const [data, allTopics, { sources }, trade, soFar] = await Promise.all([
    fiscalChartData(id),
    topics(),
    sourcesOfIndicator([id]),
    tradeSplitFor(id),
    yearToDateRows([id]),
  ]);
  // The page router sends only fiscal series here, so this cannot be null
  // unless the export changed under it -- and then the build should stop.
  if (!data) throw new Error(`${id} is not a national fiscal-year series`);
  const { series, unit } = data;
  const topic = allTopics.find((t) => t.topic_id === ind.topic_id);
  const accent = readerBlue;

  const siblings = (await indicatorsOfTopic(ind.topic_id)).filter(
    (i) => i.indicator_id !== id,
  );
  const related: MeasureItem[] = await Promise.all(
    siblings.map(async (s) => {
      const h = await headlineOf(s.indicator_id);
      return {
        id: s.indicator_id,
        name: s.name_en,
        nameNe: s.name_ne,
        href: `/indicators/${indicatorSlug(s.indicator_id)}/`,
        value: h ? exactValue(h.value, h.unit) : undefined,
        when: h?.period,
        points: h?.points,
      };
    }),
  );

  const first = series.years[0];
  const latest = series.latest;
  const statuses = [...new Set(series.years.map((y) => y.status))];

  return (
    <div
      className="indicator-story"
      style={{ "--story-accent": accent } as React.CSSProperties}
    >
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
        lede={introductionOf(ind)}
      />

      {soFar.length > 0 && (
        <Section id="so-far" title="This fiscal year so far">
          <div className="max-w-3xl">
            <YearToDateTable rows={soFar} />
          </div>
        </Section>
      )}

      <Section id="series" title="By fiscal year">
        <div className="max-w-3xl">
          <FiscalSeriesChart
            indicator={ind}
            series={series}
            unit={unit}
            title={`Nepal, ${series.years[0].label} to ${series.latest.label}`}
          />
        </div>
      </Section>

      {trade && trade.goods.length > 0 && (
        <Section id="goods" title="By kind of goods">
          <div className="max-w-3xl">
            <TradeGoodsChart id={id} trade={trade} source={fiscalSource(series)} />
          </div>
        </Section>
      )}
      {trade && (
        <Section id="partners" title="By partner">
          <div className="max-w-3xl">
            <TradePartnersChart id={id} trade={trade} source={fiscalSource(series)} />
          </div>
        </Section>
      )}

      <ShareChart />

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
            <dt className="text-ink-faint">Source</dt>
            <dd className="text-ink m-0">{fiscalSource(series)}</dd>
            <dt className="text-ink-faint">Statuses</dt>
            <dd className="text-ink m-0">
              {statuses.length === 1 && statuses[0] === "actual"
                ? "Every year shown is published as an actual figure. The publisher revises recent years, and this page follows its revisions."
                : "Each figure carries the status it was published with; a provisional year is drawn hollow and revised as the accounts are finalised."}
            </dd>
            <dt className="text-ink-faint">Adding up</dt>
            <dd className="text-ink m-0">
              {ind.is_additive
                ? "An amount for one fiscal year. Comparing years at current prices mixes real change with price change."
                : "A rate or a share: fiscal years are compared, never summed."}
              {trade &&
                " India, China and other countries add up to the total, and so do the kinds of goods."}
              {!trade &&
                series.parts.length > 0 &&
                ` The ${series.parts.map((p) => p.name.toLowerCase()).join(" and ")} groups are shown beside the overall figure, not added to it.`}
            </dd>
            <dt className="text-ink-faint">Fiscal years</dt>
            <dd className="text-ink m-0">
              {first.label} to {latest.label}. Nepal&rsquo;s fiscal year runs from
              mid-July to mid-July, so it is never drawn on the same axis as a
              calendar-year series.
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">Nepal only.</dd>
            {ind.notes && (
              <>
                <dt className="text-ink-faint">Notes</dt>
                <dd className="text-ink-soft m-0 max-w-prose">{ind.notes}</dd>
              </>
            )}
          </dl>
          <SourceNote sources={sources} />
        </div>
      </details>
    </div>
  );
}
