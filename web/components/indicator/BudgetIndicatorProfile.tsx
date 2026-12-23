import { ShareChart } from "./ShareChart";
import Link from "@/components/kit/Link";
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
import { releaseCaveat, type ReleaseCaveat } from "@/lib/budget";
import { hrefOf } from "@/lib/editorial";
import { exactValue } from "@/lib/findings";
import { headlineOf, sourcesOfIndicator } from "@/lib/indicator";
import { LOCAL_TYPES } from "@/lib/place";
import { MeasureList, type MeasureItem } from "@/components/kit/MeasureList";
import { PageHead } from "@/components/kit/PageHead";
import { RankList } from "@/components/kit/RankList";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { BudgetSection, PERCENT, shareOf } from "@/components/place/BudgetSection";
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

const ACCENT = readerBlue;

/*
  Years in which every local government's release was checked against FCGO's
  net (revised) budget and none exceeded it -- highest 98.3% -- on the
  warehouse of 21 December 2026 (audit F3). The revised budget is ingested
  but not published, so the page can state this only for years checked.
*/
const CHECKED_AGAINST_NET_BUDGET = new Set(["FY 2079/80", "FY 2081/82"]);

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
  const rel = national.releasedYear;

  const sharesOf = async (type: (p: Place) => boolean) =>
    (
      await Promise.all(
        all.filter(type).map(async (p) => {
          const b = await budgetFor(p.place_id);
          const caveat = b?.releasedYear
            ? releaseCaveat(p.place_id, b.releasedYear)
            : null;
          return { p, share: shareOf(b), caveat };
        }),
      )
    ).filter(
      (x): x is { p: Place; share: number; caveat: ReleaseCaveat | null } =>
        x.share != null,
    );

  const provinces = all.filter((p) => p.place_type === "province");
  const districts = await sharesOf((p) => p.place_type === "district");
  const locals = (await sharesOf((p) => LOCAL_TYPES.includes(p.place_type))).sort(
    (a, b) => a.share - b.share,
  );
  // Where MoF and FCGO disagree about the budget itself, the share measures
  // the disagreement, not the money (audit F2, Phungling): it is named with
  // both figures and kept out of the range and the count.
  const disputed = locals.filter((l) => l.caveat?.kind === "publishers-disagree");
  const sound = locals.filter((l) => l.caveat?.kind !== "publishers-disagree");
  const lowest = sound[0];
  const highest = sound.at(-1);
  const underHalf = sound.filter((l) => l.share < 50).length;
  const overAll = locals.filter((l) => l.share > 100).length;
  // Every year with a release, not only the latest: in FY 2079/80 most local
  // governments were released more than their original allocation (audit F3).
  const overByYear = new Map<string, { over: number; of: number }>();
  for (const p of all.filter((p) => LOCAL_TYPES.includes(p.place_type))) {
    for (const y of (await budgetFor(p.place_id))?.years ?? []) {
      if (y.released == null || !(y.allocated > 0)) continue;
      const c = overByYear.get(y.label) ?? { over: 0, of: 0 };
      c.of += 1;
      if (y.released > y.allocated) c.over += 1;
      overByYear.set(y.label, c);
    }
  }
  const overYears = [...overByYear].filter(([, c]) => c.over / c.of >= 0.1);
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
        lede="How much funding Nepal sets aside for local governments and how much it actually releases each fiscal year."
      />

      {national.years.at(-1)?.label === "FY 2082/83" && (
        <p className="text-ink-soft mt-4 max-w-prose text-[15px]">
          Covers allocations to FY 2082/83; the{" "}
          <a href="https://www.mof.gov.np/content/1751/intergovernmental-financial-transfer-2083-84/">
            FY 2083/84 book
          </a>{" "}
          is not yet added.
        </p>
      )}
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

      {national.years.some((y) => y.label === "FY 2080/81" && y.released == null) && (
        <p className="text-ink-soft my-5 max-w-prose text-[15px]">
          FY 2080/81: Rs 263.4 billion released nationally (
          <a href="https://giwmscdnone.gov.np/media/pdf_upload/%E0%A4%8F%E0%A4%95%E0%A5%80%E0%A4%95%E0%A5%83%E0%A4%A4%20%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A5%80%E0%A4%AF%20%E0%A4%B5%E0%A4%BF%E0%A4%B5%E0%A4%B0%E0%A4%A3_%E0%A4%B8%E0%A4%82%E0%A4%98%2C%E0%A4%AA%E0%A5%8D%E0%A4%B0%E0%A4%A6%E0%A5%87%E0%A4%B6%20%E0%A4%B0%20%E0%A4%B8%E0%A5%8D%E0%A4%A5%E0%A4%BE%E0%A4%A8%E0%A5%80%E0%A4%AF%20%E0%A4%B8%E0%A4%B0%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A4%B9%E0%A4%B0%E0%A5%81_2081.82_fko2id3.pdf#page=9">
            FCGO
          </a>
          ); no breakdown by local government.
        </p>
      )}
      {overYears.map(([label, c]) => (
        <p key={label} className="text-ink-soft my-5 max-w-prose text-[15px]">
          {label}: {c.over} of {c.of} local governments got more than their original
          allocation, because budgets were raised during the year
          {CHECKED_AGAINST_NET_BUDGET.has(label) &&
            " (none exceeded the revised budget)"}
          .
        </p>
      ))}
      <ShareChart />
      <details className="indicator-more">
        <summary>Explore districts and local governments</summary>
        <p>
          <Link href={"/rankings/?m=" + id} className="hit">
            Rank local governments by grants
          </Link>
        </p>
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
                ? `Only one of ${sound.length} local governments received less than half of its allocation.`
                : underHalf > 1
                  ? `${underHalf} of ${sound.length} local governments received less than half of their allocation.`
                  : `All ${sound.length} received at least half of their allocation.`}{" "}
              {overAll > 0 &&
                `${overAll} got more than their original allocation, after mid-year budget increases.`}
            </p>
            {disputed.map((d) => (
              <p
                key={d.p.place_id}
                className="text-ink-soft mt-4 max-w-prose text-[15px] leading-relaxed"
              >
                Excluded: <a href={hrefOf(d.p, byId)}>{d.p.name_en}</a>
                {districtOf(d.p) && ` (${districtOf(d.p)})`}. {d.caveat!.text}
              </p>
            ))}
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
              Allocations cover {national.years.map((y) => y.label).join(", ")}.
              Municipal release figures cover{" "}
              {national.years
                .filter((y) => y.released != null)
                .map((y) => y.label)
                .join(", ")}
              . Nepal&rsquo;s fiscal year runs from mid-July to mid-July.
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
