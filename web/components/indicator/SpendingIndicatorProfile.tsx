import Link from "@/components/kit/Link";
import { budgetFor, places, topics, type Indicator } from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { sourcesOfIndicator } from "@/lib/indicator";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PageHead } from "@/components/kit/PageHead";
import { RankList } from "@/components/kit/RankList";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { rupees } from "@/components/place/BudgetSection";
import { Timeline } from "@/components/reader/time";
import { SourceNote } from "@/components/ui";
import { ShareChart } from "./ShareChart";

const money = (n: number) => "Rs " + formatNumber(n);
const accent = readerBlue;

export async function SpendingIndicatorProfile({
  indicator,
}: {
  indicator: Indicator;
}) {
  const [all, groups, { sources }] = await Promise.all([
    places(),
    topics(),
    sourcesOfIndicator([indicator.indicator_id]),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const nepal = all.find((p) => p.place_type === "country")!;
  const group = groups.find((t) => t.topic_id === indicator.topic_id)!;
  const series = (await budgetFor(nepal.place_id))?.spending;
  const latest = series?.at(-1);
  if (!series || !latest) throw new Error("Missing national expenditure");
  const districts = await Promise.all(
    all
      .filter((p) => p.place_type === "district")
      .map(async (p) => {
        const point = (await budgetFor(p.place_id))?.spending.find(
          (y) => y.periodStart === latest.periodStart,
        );
        if (!point)
          throw new Error(`Missing expenditure for ${p.name_en}, ${latest.label}`);
        return {
          id: p.place_id,
          name: p.name_en,
          href: hrefOf(p, byId) + "#budget",
          value: point.spent,
          text: money(point.spent),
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
          { name: group.name_en, href: `/topics/${group.slug}/` },
        ]}
        title={indicator.name_en}
        titleNe={indicator.name_ne}
        lede="Actual spending by Nepal’s local governments from all funding sources, including their own revenue and grants."
      />
      <Section title="Local spending">
        <ChartFrame
          title="Total spent by fiscal year"
          accent={accent}
          finding={`${money(latest.spent)} in ${latest.label}`}
          source="Financial Comptroller General Office"
          status="Actual expenditure"
          about="Schedule 4.1 of the consolidated financial statements. Figures are in current rupees. Federal grants are one source of funding and must not be added to expenditure."
          table={
            <KitTable
              caption="Local spending across Nepal, in rupees"
              columns={[
                { label: "Fiscal year" },
                { label: "Spent (Rs)", numeric: true },
              ]}
              rows={series.map((y) => ({
                key: y.label,
                cells: [y.label, formatNumber(y.spent)],
              }))}
            />
          }
        >
          <div className="dn-chart">
            <Timeline
              name="Local spending"
              style="stems"
              nominal
              status="actual"
              points={series.map((y) => ({
                label: y.label,
                year: Number(y.periodStart.slice(0, 4)),
                value: y.spent,
                text: rupees(y.spent),
              }))}
            />
          </div>
        </ChartFrame>
        <ShareChart />
      </Section>
      <Section
        title={`By district, ${latest.label}`}
        sub="Each amount sums the spending of local governments in that district. Select a district for its finances."
      >
        <RankList
          rows={districts}
          accent={accent}
          label="Districts by local spending"
        />
      </Section>
      <details id="about">
        <summary>About this indicator</summary>
        <SourceNote sources={sources} />
      </details>
      <p>
        <Link href="/rankings/?m=local_government_expenditure" className="hit">
          Rank local governments
        </Link>
      </p>
      <Link href="/indicators/federal-transfers-to-local-governments/">
        Federal grants to local governments →
      </Link>
    </div>
  );
}
