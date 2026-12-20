import { gdpFor, places, type Gdp, type Place } from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { getDataFor } from "@/lib/exports";
import type { Unit } from "@/lib/types";
import {
  GDP_SOURCE,
  GdpProvinceBars,
  GdpSourceLine,
  GdpYearBars,
  mn,
  statusWord,
} from "@/components/economy/GdpSection";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { QuickStat, QuickStatRow } from "@/components/kit/Stats";
import { topicColor } from "@/components/kit/topic";
import { rupees } from "@/components/place/BudgetSection";

/*
  A province's economy on its place page: its own GDP by fiscal year, and
  where it sits among the seven provinces (ADR-0011's second own-view
  indicator; the chart language is GdpSection's, drawn from the same
  exported pieces so the hub, the indicator page and the place pages cannot
  drift apart).

  Only provinces render this. NSO publishes provincial GDP for exactly
  Nepal and the seven provinces, so a district or local-government page has
  no figure and must show no section -- a dash where nothing was measured is
  information, an empty section is noise.

  The rupee series is at current prices and states no growth rate. The
  share of Nepal, though, is comparable across years: numerator and
  denominator are at the same year's prices, so the deflator cancels. That
  share is the one across-year movement this section allows itself.
*/

const ACCENT = topicColor("economy");

const PCT_OF_GDP: Unit = {
  unit_id: "percent_of_national_gdp",
  unit_kind: "ratio",
  symbol: "%",
  name_en: "percent of national GDP",
  currency_code: null,
  price_basis: null,
};

const ORDINAL = [
  "largest",
  "2nd largest",
  "3rd largest",
  "4th largest",
  "5th largest",
  "6th largest",
  "smallest",
];

export async function EconomySection({ place }: { place: Place }) {
  if (place.place_type !== "province") return null;
  const gdp = await gdpFor(place.place_id);
  if (!gdp) return null;

  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const nepal = all.find((p) => p.place_type === "country")!;
  const national = await gdpFor(nepal.place_id);
  if (!national) return null;

  const ranked = (
    await Promise.all(
      all
        .filter((p) => p.place_type === "province")
        .map(async (p) => ({ place: p, gdp: await gdpFor(p.place_id) })),
    )
  )
    .filter((r): r is { place: Place; gdp: Gdp } => r.gdp != null)
    .sort((a, b) => b.gdp.latest.value - a.gdp.latest.value);
  const rank = ranked.findIndex((r) => r.place.place_id === place.place_id) + 1;

  // Shares are aligned by period, never by array position, so a province
  // missing a year could not silently divide by the wrong national figure.
  const nationalByPeriod = new Map(national.years.map((y) => [y.periodStart, y.value]));
  const shareIn = (y: { periodStart: string; value: number }) => {
    const whole = nationalByPeriod.get(y.periodStart);
    return whole ? (y.value / whole) * 100 : null;
  };

  const latest = gdp.latest;
  const first = gdp.years[0];
  const shareLatest = shareIn(latest);
  const shareFirst = shareIn(first);
  const shareMoved =
    shareLatest != null && shareFirst != null ? shareLatest - shareFirst : null;
  const shareFinding =
    shareLatest != null && shareFirst != null && shareMoved != null
      ? `${place.name_en} produced ${shareLatest.toFixed(1)}% of national GDP in ${latest.label}, ${
          Math.abs(shareMoved) < 0.05
            ? `unchanged from ${first.label}`
            : `${shareMoved > 0 ? "up" : "down"} from ${shareFirst.toFixed(1)}% in ${first.label}`
        }.`
      : undefined;

  return (
    <Section
      id="economy"
      preview={{
        topic: "economy",
        text: `Provincial GDP was ${rupees(latest.value)} in ${latest.label}${latest.status === "provisional" ? " (provisional)" : ""}.`,
      }}
      title="Economy"
      sub={`What ${place.name_en}'s economy produces in a fiscal year, and where that sits among the seven provinces. NSO's provincial accounts, at current prices; Nepal's fiscal year runs mid-July to mid-July.`}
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
          {shareLatest != null && (
            <QuickStat
              label="Share of Nepal"
              value={shareLatest}
              unit={PCT_OF_GDP}
              when={latest.label}
            />
          )}
          <QuickStat
            label="Among the provinces"
            value={rank}
            text={ORDINAL[rank - 1] ?? `${rank} of ${ranked.length}`}
            when={`of ${ranked.length}, by GDP, ${latest.label}`}
          />
        </QuickStatRow>
      </div>

      <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
        <ChartFrame
          title="GDP by fiscal year"
          getData={getDataFor("gdp_current_npr", "province")}
          finding={shareFinding}
          accent={ACCENT}
          source={GDP_SOURCE}
          status="Current prices"
          about="Each year's production valued at that year's prices, so the rupee series mixes real growth with inflation and the change between two years is not a growth rate. The share of Nepal is comparable across years, because both sides of the ratio are at the same year's prices. The newest year is a provisional estimate."
          table={
            <KitTable
              caption={`Gross domestic product of ${place.name_en} by fiscal year, in millions of rupees at current prices`}
              columns={[
                { label: "Fiscal year" },
                { label: "GDP (Rs million)", numeric: true },
                { label: "Share of Nepal", numeric: true },
                { label: "Status" },
              ]}
              rows={gdp.years.map((y) => ({
                key: y.label,
                cells: [
                  y.label,
                  mn(y.value),
                  shareIn(y) != null ? `${shareIn(y)!.toFixed(1)}%` : "—",
                  statusWord(y.status),
                ],
              }))}
            />
          }
        >
          <GdpYearBars years={gdp.years} />
        </ChartFrame>

        <ChartFrame
          title={`Among the provinces, ${latest.label}`}
          getData={getDataFor("gdp_current_npr", "province", { chartShowsAll: true })}
          finding={
            shareLatest != null
              ? `${place.name_en} has the ${ORDINAL[rank - 1] ?? `${rank}th largest`} provincial economy, at ${shareLatest.toFixed(1)}% of Nepal's GDP.`
              : undefined
          }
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
                  shareIn(r.gdp.latest) != null
                    ? `${shareIn(r.gdp.latest)!.toFixed(1)}%`
                    : "—",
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
            focusId={place.place_id}
            label={`Provinces by gross domestic product, ${latest.label}; ${place.name_en} is this page's province`}
          />
        </ChartFrame>
      </div>

      <GdpSourceLine />
    </Section>
  );
}
