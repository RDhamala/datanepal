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
import { DisasterSection } from "@/components/environment/DisasterSection";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for disasters. Its own template because the records are
  held from the generic accessors (OWN_VIEW_DATASETS), and because deaths,
  injuries, houses and incidents only make sense read together. The charts are
  DisasterSection's, shared with the Environment hub.
*/

const ACCENT = readerBlue;

export async function DisasterIndicatorProfile({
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
        lede="People killed or injured and houses destroyed in fires, floods, landslides, storms, lightning and earthquakes, as recorded in the national register."
      />

      <DisasterSection title="Across Nepal" />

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
            <dt className="text-ink-faint">Completeness</dt>
            <dd className="text-ink m-0">
              A record exists only where someone reported an incident. A place with no
              record is shown as having none, not as zero.
            </dd>
            <dt className="text-ink-faint">Left out</dt>
            <dd className="text-ink m-0">
              Drowning, snake bite, cold waves, epidemics and avalanches, which the
              register records in some years and hardly in others. Also money lost,
              which is missing from about half the records.
            </dd>
            <dt className="text-ink-faint">Period</dt>
            <dd className="text-ink m-0">
              Calendar years from 2018 to the last full year. Local governments have one
              total for 2018 to 2022.
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">
              Nepal, 7 provinces, 77 districts and local governments. After 2022 about
              half the records give only the district, so local figures stop there.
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
