import { gdpFor, places, type Gdp, type GdpYear, type Place } from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { getDataFor } from "@/lib/exports";
import { formatNumber } from "@/lib/format";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { QuickStat, QuickStatRow } from "@/components/kit/Stats";
import { topicColor } from "@/components/kit/topic";
import { rupees } from "@/components/place/BudgetSection";

/*
  Provincial GDP: what Nepal's economy produces in a fiscal year, and each
  province's part of it. NSO produces the accounts; NRB publishes them.

  Every period is a fiscal year labelled by formatPeriod ("FY 2082/83"), and
  the newest year carries NRB's provisional flag wherever it appears. The
  figures are at the prices of their own year, so nothing here states a
  change between years as growth: a nominal rise mixes real growth with
  inflation, and saying which part is which needs a deflator this dataset
  does not carry.

  The building blocks (year bars, province bars, source line) are exported so
  the province place pages draw the same chart language from the same code --
  the rule that keeps BudgetSection and the budget indicator page from
  drifting apart applies here too.
*/

const ACCENT = topicColor("economy");
const NSO = "National Statistics Office";
export const GDP_SOURCE = "National Statistics Office, via Nepal Rastra Bank";

/** The source's own precision: the workbook publishes millions of rupees. */
export const mn = (v: number) => formatNumber(Math.round(v / 1e6));
export const statusWord = (s: string) =>
  s === "provisional" ? "Provisional" : "Actual";

/** One bar per fiscal year; a provisional year is hollow and says so. */
export function GdpYearBars({ years }: { years: GdpYear[] }) {
  const max = Math.max(...years.map((y) => y.value));
  const hasProvisional = years.some((y) => y.status === "provisional");
  return (
    <>
      <ul className="m-0 list-none space-y-2.5 p-0">
        {years.map((y) => (
          <li key={y.label} className="flex items-center gap-3">
            <span className="text-ink w-20 shrink-0 text-[13px] font-semibold">
              {y.label}
            </span>
            <div className="h-4 min-w-0 flex-1" aria-hidden="true">
              <div
                className="h-full"
                style={{
                  width: `${Math.max((y.value / max) * 100, 0.5)}%`,
                  background: y.status === "provisional" ? "transparent" : ACCENT,
                  border:
                    y.status === "provisional" ? `1.5px solid ${ACCENT}` : undefined,
                }}
              />
            </div>
            <span className="text-ink-soft tabular w-36 shrink-0 text-right text-[12px]">
              {rupees(y.value)}
              {y.status === "provisional" && " · provisional"}
            </span>
          </li>
        ))}
      </ul>
      {hasProvisional && (
        <ul className="mt-5 flex gap-5 text-[12px]" aria-hidden="true">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4" style={{ background: ACCENT }} />
            <span className="text-ink-soft">Actual</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-4 border-[1.5px]"
              style={{ borderColor: ACCENT }}
            />
            <span className="text-ink-soft">Provisional</span>
          </li>
        </ul>
      )}
    </>
  );
}

export type GdpProvinceRow = {
  placeId: string;
  name: string;
  href: string;
  value: number;
};

/**
 * The seven provinces ranked by GDP, names as real links. With `focusId`,
 * that province's row is emphasised and the rest recede -- the place-page
 * reading of the same chart.
 */
export function GdpProvinceBars({
  rows,
  focusId,
  label,
}: {
  rows: GdpProvinceRow[];
  focusId?: string;
  label: string;
}) {
  const ranked = [...rows].sort((a, b) => b.value - a.value);
  const max = ranked[0]?.value || 1;
  return (
    <ol className="m-0 list-none space-y-2.5 p-0" aria-label={label}>
      {ranked.map((r, i) => {
        const on = r.placeId === focusId;
        return (
          <li key={r.placeId} className="flex items-center gap-3">
            <span className="text-ink-faint tabular w-4 shrink-0 text-right text-[12px]">
              {i + 1}
            </span>
            <a
              href={r.href}
              aria-current={on ? "page" : undefined}
              className={`w-28 shrink-0 truncate text-[13px] ${on ? "text-ink font-semibold" : "text-ink"}`}
            >
              {r.name}
            </a>
            <div className="h-4 min-w-0 flex-1" aria-hidden="true">
              <div
                className="h-full"
                style={{
                  width: `${Math.max((r.value / max) * 100, 0.5)}%`,
                  background: ACCENT,
                  opacity: focusId && !on ? 0.4 : 1,
                }}
              />
            </div>
            <span
              className={`tabular w-28 shrink-0 text-right text-[12px] ${on ? "text-ink font-semibold" : "text-ink-soft"}`}
            >
              {rupees(r.value)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function GdpSourceLine() {
  return (
    <p className="border-line text-ink-faint mt-10 border-t pt-2 text-[12px]">
      Source: {NSO}, provincial GDP, published in Nepal Rastra Bank&rsquo;s Database on
      Nepalese Economy. Rupees at current prices; the newest year is a provisional
      estimate.
    </p>
  );
}

export async function GdpSection({
  title = "Gross domestic product",
}: {
  /** The Economy hub keeps the default; the indicator page supplies its own,
      so the section heading does not repeat the page's h1 word for word. */
  title?: string;
} = {}) {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const nepal = all.find((p) => p.place_type === "country")!;
  const national = await gdpFor(nepal.place_id);
  if (!national) return null;
  const latest = national.latest;

  const ranked = (
    await Promise.all(
      all
        .filter((p) => p.place_type === "province")
        .map(async (p) => ({ place: p, gdp: await gdpFor(p.place_id) })),
    )
  )
    .filter((r): r is { place: Place; gdp: Gdp } => r.gdp != null)
    .sort((a, b) => b.gdp.latest.value - a.gdp.latest.value);

  const top = ranked[0];
  const bottom = ranked.at(-1)!;
  const share = (v: number) => (v / latest.value) * 100;

  return (
    <Section
      id="gdp"
      title={title}
      sub={`What Nepal's economy produces in a fiscal year, and each province's part of it. The seven provinces sum to the national figure. Nepal's fiscal year runs mid-July to mid-July.`}
    >
      <div className="mb-14">
        <QuickStatRow>
          <QuickStat
            label="Gross domestic product"
            value={latest.value}
            text={rupees(latest.value)}
            when={
              latest.status === "provisional"
                ? `${latest.label} · provisional`
                : latest.label
            }
            accent={ACCENT}
          />
          <QuickStat
            label="Largest provincial economy"
            value={top.gdp.latest.value}
            text={top.place.name_en}
            when={latest.label}
            extra={`${rupees(top.gdp.latest.value)} · ${share(top.gdp.latest.value).toFixed(0)}% of Nepal`}
          />
          <QuickStat
            label="Smallest provincial economy"
            value={bottom.gdp.latest.value}
            text={bottom.place.name_en}
            when={latest.label}
            extra={`${rupees(bottom.gdp.latest.value)} · ${share(bottom.gdp.latest.value).toFixed(0)}% of Nepal`}
          />
        </QuickStatRow>
      </div>

      <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
        <ChartFrame
          title="GDP by fiscal year"
          getData={getDataFor("gdp_current_npr", "country")}
          finding={`The ${latest.label} ${latest.status === "provisional" ? "provisional estimate" : "figure"} is ${rupees(latest.value)}.`}
          accent={ACCENT}
          source={GDP_SOURCE}
          status="Current prices"
          about="Each year's production valued at that year's prices, so the series mixes real growth with inflation: the change between two years is not a growth rate. The newest year is a provisional estimate, revised as the accounts are finalised."
          table={
            <KitTable
              caption="Nepal's gross domestic product by fiscal year, in millions of rupees at current prices"
              columns={[
                { label: "Fiscal year" },
                { label: "GDP (Rs million)", numeric: true },
                { label: "Status" },
              ]}
              rows={national.years.map((y) => ({
                key: y.label,
                cells: [y.label, mn(y.value), statusWord(y.status)],
              }))}
            />
          }
        >
          <GdpYearBars years={national.years} />
        </ChartFrame>

        <ChartFrame
          title={`GDP by province, ${latest.label}`}
          getData={getDataFor("gdp_current_npr", "province", { chartShowsAll: true })}
          finding={`${top.place.name_en} produces ${share(top.gdp.latest.value).toFixed(0)}% of national GDP, ${(top.gdp.latest.value / bottom.gdp.latest.value).toFixed(1)} times ${bottom.place.name_en}.`}
          accent={ACCENT}
          source={GDP_SOURCE}
          status={
            latest.status === "provisional"
              ? `${latest.label} · provisional`
              : latest.label
          }
          about="Each province's gross value added plus its share of taxes less subsidies on products, as NSO's provincial accounts allocate them. A bigger economy is not a richer one: these are totals, not figures per person."
          table={
            <KitTable
              caption={`Gross domestic product of each province, ${latest.label}, in millions of rupees at current prices`}
              columns={[
                { label: "Province" },
                { label: "GDP (Rs million)", numeric: true },
                { label: "Share of Nepal", numeric: true },
              ]}
              rows={ranked.map((r) => ({
                key: r.place.place_id,
                cells: [
                  r.place.name_en,
                  mn(r.gdp.latest.value),
                  `${share(r.gdp.latest.value).toFixed(1)}%`,
                ],
              }))}
            />
          }
        >
          <GdpProvinceBars
            rows={ranked.map((r) => ({
              placeId: r.place.place_id,
              name: r.place.name_en,
              href: hrefOf(r.place, byId),
              value: r.gdp.latest.value,
            }))}
            label={`Provinces by gross domestic product, ${latest.label}`}
          />
        </ChartFrame>
      </div>

      <GdpSourceLine />
    </Section>
  );
}
