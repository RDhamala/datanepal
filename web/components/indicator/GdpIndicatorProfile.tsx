import { ShareChart } from "./ShareChart";
import {
  gdpFor,
  indicatorSlug,
  indicatorsOfTopic,
  places,
  topics,
  units,
  type Indicator,
} from "@/lib/data";
import { exactValue } from "@/lib/findings";
import { headlineOf, sourcesOfIndicator } from "@/lib/indicator";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { topicColor } from "@/components/kit/topic";
import { GdpSection } from "@/components/economy/GdpSection";
import { rupees } from "@/components/place/BudgetSection";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for gross domestic product (provincial GDP).

  Its own template, like the budget's, because every figure is a fiscal year
  held from the generic accessors (HELD_PERIOD_TYPES): IndicatorProfile's
  series and comparisons read a period as a calendar year and would caption
  FY 2082/83 as "2025". Every number here comes from gdpFor, which labels
  the year with formatPeriod and carries the provisional status with the
  newest figure.

  The charts are the Economy hub's GdpSection, so the two pages cannot
  drift apart. What this page adds is the measure's own documentation.
*/

const ACCENT = topicColor("economy");

export async function GdpIndicatorProfile({
  indicator: ind,
}: {
  indicator: Indicator;
}) {
  const [all, allTopics, us] = await Promise.all([places(), topics(), units()]);
  const nepal = all.find((p) => p.place_type === "country")!;
  const topic = allTopics.find((t) => t.topic_id === ind.topic_id);
  const unit = us.find((u) => u.unit_id === ind.default_unit_id);
  const id = ind.indicator_id;

  const national = (await gdpFor(nepal.place_id))!;
  const latest = national.latest;
  const firstActual = national.years[0];

  const { sources } = await sourcesOfIndicator([id]);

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

  const answer =
    `Nepal's gross domestic product for ${latest.label} is ${rupees(
      latest.value,
    )} at current prices` +
    (latest.status === "provisional" ? ", a provisional estimate." : ".");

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
            ? { label: topic.name_en, href: `/topics/${topic.slug}/`, accent: ACCENT }
            : undefined
        }
        title={ind.name_en}
        titleNe={ind.name_ne}
        lede="The value of goods and services produced in Nepal each fiscal year, measured in rupees at current prices."
      />

      <section aria-labelledby="answer">
        <h2 id="answer" className="sr-only">
          Latest figure
        </h2>
        <p className="text-ink max-w-prose text-[clamp(1.15rem,1rem+0.5vw,1.4rem)] leading-snug">
          {answer}
        </p>
      </section>

      <GdpSection title="By fiscal year and by province" />

      <ShareChart
        title="Gross domestic product at current prices"
        source="National Statistics Office · Nepal"
        rows={national.years.map((y) => ({
          label: y.label + (y.status === "provisional" ? " (provisional)" : ""),
          value: y.value,
          text: rupees(y.value),
        }))}
      />

      {related.length > 0 && topic && (
        <Section
          id="related"
          title={`More in ${topic.name_en}`}
          link={{ href: `/topics/${topic.slug}/`, label: topic.name_en }}
        >
          <MeasureList
            items={related}
            accent={ACCENT}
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
            <dt className="text-ink-faint">Prices</dt>
            <dd className="text-ink m-0">
              Current prices: each year&rsquo;s production valued at that year&rsquo;s
              prices. A change between two years mixes real growth with inflation, so
              this series states no growth rate.
            </dd>
            <dt className="text-ink-faint">Statuses</dt>
            <dd className="text-ink m-0">
              The newest year is a provisional estimate, and recent years are revised as
              the National Statistics Office finalises the accounts. Each figure here
              carries the status it was published with.
            </dd>
            <dt className="text-ink-faint">Adding up</dt>
            <dd className="text-ink m-0">
              The seven provinces sum to the national figure: each province&rsquo;s
              gross value added, plus its share of taxes less subsidies on products.
            </dd>
            <dt className="text-ink-faint">Fiscal years</dt>
            <dd className="text-ink m-0">
              {firstActual.label} to {latest.label}. Nepal&rsquo;s fiscal year runs from
              mid-July to mid-July.
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">Nepal and its 7 provinces.</dd>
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
