import { ShareChart } from "./ShareChart";
import {
  indicatorSlug,
  indicatorsOfTopic,
  topics,
  units,
  type Indicator,
} from "@/lib/data";
import { exactValue } from "@/lib/findings";
import { headlineOf, sourcesOfIndicator } from "@/lib/indicator";
import { introductionOf } from "@/lib/introductions";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { FarmTopicSection } from "@/components/agriculture/FarmSection";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for the agriculture census's farm land, holdings and
  parcels. Its own template because every figure is a 2022 sample estimate,
  held from the generic accessors: IndicatorProfile would draw local land
  without its range, and set it beside the 2021 population census. The charts
  are FarmTopicSection's, shared with the Agriculture hub.
*/

const ACCENT = readerBlue;

export async function FarmIndicatorProfile({
  indicator: ind,
}: {
  indicator: Indicator;
}) {
  const [allTopics, us] = await Promise.all([topics(), units()]);
  const topic = allTopics.find((t) => t.topic_id === ind.topic_id);
  const unit = us.find((u) => u.unit_id === ind.default_unit_id);
  const id = ind.indicator_id;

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

      <FarmTopicSection
        title="Across Nepal"
        measure={
          id === "agricultural_holdings"
            ? "holdings"
            : id === "agricultural_parcels"
              ? "parcels"
              : "land"
        }
      />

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
          <dl className="grid max-w-3xl gap-x-10 gap-y-5 text-[14px] sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-ink-faint">Unit</dt>
            <dd className="text-ink m-0">{unit?.name_en ?? "Not stated"}</dd>
            <dt className="text-ink-faint">Margin of error</dt>
            <dd className="text-ink m-0">
              NSO publishes a 95% interval for each local government&rsquo;s farm land.
              It publishes none for Nepal, provinces and districts.
            </dd>
            <dt className="text-ink-faint">Period</dt>
            <dd className="text-ink m-0">
              Fieldwork from 19 April to 2 June 2022. Each figure is as of the day the
              holding was visited.
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">
              Farm land for Nepal, 7 provinces, 77 districts and 753 local governments.
              Holdings and parcels down to districts.
            </dd>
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
