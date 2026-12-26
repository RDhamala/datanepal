import { ShareChart } from "@/components/indicator/ShareChart";
import { indicatorSlug, indicatorsOfTopic, topics, type Indicator } from "@/lib/data";
import { exactValue } from "@/lib/findings";
import { headlineOf } from "@/lib/indicator";
import { introductionOf } from "@/lib/introductions";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { ProvinceSpendingSection } from "@/components/budget/ProvinceSpending";

/*
  The indicator page for province government spending. Its own template, as
  for GDP and the budget: every figure is a fiscal year held from the
  generic accessors. The charts are the topic's ProvinceSpendingSection, so
  the two pages cannot drift apart.
*/

const ACCENT = readerBlue;

export async function ProvinceSpendingIndicatorProfile({
  indicator: ind,
}: {
  indicator: Indicator;
}) {
  const topic = (await topics()).find((t) => t.topic_id === ind.topic_id);
  const siblings = (await indicatorsOfTopic(ind.topic_id)).filter(
    (i) => i.indicator_id !== ind.indicator_id,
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
      style={{ "--story-accent": ACCENT } as React.CSSProperties}
    >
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
        lede={introductionOf(ind)}
      />

      <ProvinceSpendingSection title="By function and by province" />

      <ShareChart />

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
          <p>{ind.notes}</p>
        </div>
      </details>
    </div>
  );
}
