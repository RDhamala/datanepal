import { ShareChart } from "./ShareChart";
import { indicatorSlug, indicatorsOfTopic, topics, type Indicator } from "@/lib/data";
import { exactValue } from "@/lib/findings";
import { introductionOf } from "@/lib/introductions";
import { headlineOf, sourcesOfIndicator } from "@/lib/indicator";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import {
  MonthlySeriesChart,
  monthlyChartData,
} from "@/components/economy/MonthlySeries";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for a series published only by Nepali month (NRB's
  monthly CPI change and foreign exchange reserves, ADR-0023). Its own
  template because IndicatorProfile reads a period as a calendar year, and a
  Nepali month is held from it. Every figure comes from monthlySeriesFor.
*/

export async function MonthlyIndicatorProfile({
  indicator: ind,
}: {
  indicator: Indicator;
}) {
  const id = ind.indicator_id;
  const [data, allTopics, { sources }] = await Promise.all([
    monthlyChartData(id),
    topics(),
    sourcesOfIndicator([id]),
  ]);
  // Only monthly series are routed here, so a null means the export changed
  // under the page, and the build should stop.
  if (!data) throw new Error(`${id} has no monthly series`);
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

      <Section id="months" title="By month">
        <div className="max-w-3xl">
          <MonthlySeriesChart
            indicator={ind}
            series={series}
            unit={unit}
            title={`Nepal, ${series.months[0].label} to ${series.latest.label}`}
          />
        </div>
      </Section>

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
            <dt className="text-ink-faint">Months</dt>
            <dd className="text-ink m-0">
              Nepali months, from Shrawan to Ashadh, each named by the Gregorian month
              it ends in: the end of Kartik is mid-November. Nepal Rastra Bank revises
              the latest months, which are provisional.
            </dd>
            <dt className="text-ink-faint">Adding up</dt>
            <dd className="text-ink m-0">
              {series.parts.length
                ? `A rate. The ${series.parts.map((p) => p.name.toLowerCase()).join(" and ")} groups are shown beside the overall figure, not added to it.`
                : "A figure at the end of each month, never summed across months."}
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
