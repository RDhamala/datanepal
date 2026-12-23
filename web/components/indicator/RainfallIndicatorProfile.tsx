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
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { RainfallSection } from "@/components/environment/RainfallSection";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for rainfall. Its own template because the figures come in
  three kinds (years, monsoons, monthly averages) that only make sense together,
  and are held from the generic accessors (HELD_DATASETS). The charts are
  RainfallSection's, shared with the Environment hub.
*/

const ACCENT = readerBlue;

export async function RainfallIndicatorProfile({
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
        lede="How much rain falls in each province and district, when it comes, and how each monsoon since 1981 compares with the average."
      />

      <RainfallSection title="Across Nepal" />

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
            <dt className="text-ink-faint">Method</dt>
            <dd className="text-ink m-0">
              Satellite images corrected with rain gauges, on a grid of about 5 km,
              averaged over each area by the World Food Programme. Nepal&rsquo;s figure
              is worked out here from the seven provinces.
            </dd>
            <dt className="text-ink-faint">Period</dt>
            <dd className="text-ink m-0">
              Every complete year and monsoon since 1981. The long-run average covers
              1989 to 2018. Recent weeks are left out until the source marks them final.
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">
              Nepal, 7 provinces and 77 districts, using today&rsquo;s boundaries for
              every year. There are no figures for local governments.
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
