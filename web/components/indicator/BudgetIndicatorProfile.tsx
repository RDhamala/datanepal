import { ShareChart } from "./ShareChart";
import {
  budgetFor,
  indicatorSlug,
  indicatorsOfTopic,
  places,
  topics,
  units,
  type Indicator,
  type Place,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { exactValue } from "@/lib/findings";
import { headlineOf, sourcesOfIndicator } from "@/lib/indicator";
import { LOCAL_TYPES } from "@/lib/place";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { RankList } from "@/components/kit/RankList";
import { Section } from "@/components/kit/Section";
import { topicColor } from "@/components/kit/topic";
import {
  BudgetSection,
  PERCENT,
  rupees,
  shareOf,
} from "@/components/place/BudgetSection";
import { SourceNote } from "@/components/ui";

/*
  The indicator page for federal grants to local governments (ADR-0011).

  Its own template, not a fourth layout inside IndicatorProfile, because
  every figure is a fiscal year held from the generic accessors
  (HELD_PERIOD_TYPES): IndicatorProfile's maps, series and comparisons read a
  period as a calendar year and would caption FY 2082/83 as "2025". Every
  number here comes from budgetFor, which labels the year with formatPeriod
  and keeps an allocation and a release apart.

  The national section is the place-page BudgetSection for Nepal, ranked
  across provinces, so the two pages cannot drift apart. Below it the page
  adds what only an indicator page has room for: every district, and the
  spread across all 753 local governments.
*/

const ACCENT = topicColor("government");

export async function BudgetIndicatorProfile({
  indicator: ind,
}: {
  indicator: Indicator;
}) {
  const [all, allTopics, us] = await Promise.all([places(), topics(), units()]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const nepal = all.find((p) => p.place_type === "country")!;
  const topic = allTopics.find((t) => t.topic_id === ind.topic_id);
  const unit = us.find((u) => u.unit_id === ind.default_unit_id);
  const id = ind.indicator_id;

  const national = (await budgetFor(nepal.place_id))!;
  const latest = national.years.at(-1)!;
  const rel = national.releasedYear;
  const share = shareOf(national);

  const sharesOf = async (type: (p: Place) => boolean) =>
    (
      await Promise.all(
        all
          .filter(type)
          .map(async (p) => ({ p, share: shareOf(await budgetFor(p.place_id)) })),
      )
    ).filter((x): x is { p: Place; share: number } => x.share != null);

  const provinces = all.filter((p) => p.place_type === "province");
  const districts = await sharesOf((p) => p.place_type === "district");
  const locals = (await sharesOf((p) => LOCAL_TYPES.includes(p.place_type))).sort(
    (a, b) => a.share - b.share,
  );
  const lowest = locals[0];
  const highest = locals.at(-1);
  const underHalf = locals.filter((l) => l.share < 50).length;
  const districtOf = (p: Place) =>
    p.parent_place_id ? byId.get(p.parent_place_id)?.name_en : undefined;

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
    `Nepal's federal government allocated ${rupees(
      latest.allocated,
    )} in grants to its ${locals.length} local governments for ${latest.label}.` +
    (rel && share != null
      ? ` For ${rel.label}, ${rupees(rel.released!)} of the ${rupees(
          rel.allocated,
        )} allocated was released: ${share.toFixed(1)}%.`
      : "");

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
        lede="How much funding Nepal sets aside for local governments and how much it actually releases each fiscal year."
      />

      <section aria-labelledby="answer">
        <h2 id="answer" className="sr-only">
          Latest figure
        </h2>
        <p className="text-ink max-w-prose text-[clamp(1.15rem,1rem+0.5vw,1.4rem)] leading-snug">
          {answer}
        </p>
      </section>

      <BudgetSection
        place={nepal}
        ancestors={[]}
        peers={provinces.map((p) => ({
          placeId: p.place_id,
          name: p.name_en,
          href: hrefOf(p, byId),
        }))}
        peerNoun="provinces"
        isLocal={false}
      />

      <ShareChart
        title="Federal grants allocated to local governments"
        source="Ministry of Finance · Nepal · Budget allocations"
        rows={national.years.map((y) => ({
          label: y.label,
          value: y.allocated,
          text: rupees(y.allocated),
        }))}
      />
      <details className="indicator-more">
        <summary>Explore districts and local governments</summary>
        {rel && districts.length > 0 && (
          <Section
            id="districts"
            title="By district"
            sub={`Share of the ${rel.label} allocation released to the local governments of each of the ${districts.length} districts, summed.`}
          >
            <div className="max-w-3xl">
              <RankList
                rows={districts.map(({ p, share }) => ({
                  id: p.place_id,
                  name: p.name_en,
                  href: hrefOf(p, byId),
                  value: share,
                }))}
                unit={PERCENT}
                accent={ACCENT}
                limit={10}
                label={`Districts by share of federal grant allocation released to their local governments, ${rel.label}`}
              />
            </div>
          </Section>
        )}

        {rel && lowest && highest && (
          <Section id="local" title="Across local governments">
            <p className="text-ink max-w-prose text-[15px] leading-relaxed">
              Release ÷ allocation for {rel.label} runs from {lowest.share.toFixed(1)}%
              in <a href={hrefOf(lowest.p, byId)}>{lowest.p.name_en}</a>
              {districtOf(lowest.p) && ` (${districtOf(lowest.p)})`} to{" "}
              {highest.share.toFixed(1)}% in{" "}
              <a href={hrefOf(highest.p, byId)}>{highest.p.name_en}</a>
              {districtOf(highest.p) && ` (${districtOf(highest.p)})`}.{" "}
              {underHalf === 1
                ? `Only one of ${locals.length} local governments received less than half of its allocation.`
                : underHalf > 1
                  ? `${underHalf} of ${locals.length} local governments received less than half of their allocation.`
                  : `Every one of the ${locals.length} local governments received at least half of its allocation.`}{" "}
              A low share can mean money held back, or a budget changed during the year;
              above 100% means more was released than the original allocation. Every
              local government&rsquo;s page shows its own figures.
            </p>
          </Section>
        )}
      </details>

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
            <dt className="text-ink-faint">Two stages</dt>
            <dd className="text-ink m-0">
              An allocation is what the Ministry of Finance&rsquo;s budget assigned at
              the start of the fiscal year. A release is what the Financial Comptroller
              General Office&rsquo;s accounts show left the federal treasury during it.
              They describe the same money at different stages, so they are shown side
              by side and never added together.
            </dd>
            <dt className="text-ink-faint">Adding up</dt>
            <dd className="text-ink m-0">
              Within each stage, local governments sum to their district, districts to
              their province, provinces to Nepal. Grants to the provincial governments
              themselves are not included.
            </dd>
            <dt className="text-ink-faint">Fiscal years</dt>
            <dd className="text-ink m-0">
              Allocations for {national.years.map((y) => y.label).join(" and ")}
              {rel ? `; releases for ${rel.label}` : ""}. Nepal&rsquo;s fiscal year runs
              from mid-July to mid-July.
            </dd>
            <dt className="text-ink-faint">Geography</dt>
            <dd className="text-ink m-0">
              Nepal, 7 provinces, {districts.length} districts, {locals.length} local
              governments.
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
