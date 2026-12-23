import {
  englishUnit,
  fiscalSeriesFor,
  indicators,
  producerOf,
  units,
  type FiscalPoint,
  type FiscalSeries,
  type Indicator,
} from "@/lib/data";
import { exactValue } from "@/lib/findings";
import { formatNumber } from "@/lib/format";
import { requiredCredit } from "@/lib/licence";
import type { Unit } from "@/lib/types";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { topicColor } from "@/components/kit/topic";
import { Timeline } from "@/components/reader/time";
import "@/app/(en)/charts.css";

/*
  National fiscal-year series: NRB's fiscal-year CPI, and NSO's national
  accounts and NRB's trade and current account as ADB's KIDB compiles them.

  Every period is a fiscal year labelled by formatPeriod ("FY 2081/82"), and a
  value carries its status wherever it appears. These are drawn as one stem per
  fiscal year, never as a line on the same axis as a calendar-year series: the
  World Bank's calendar-year inflation and NRB's fiscal-year inflation answer
  the same question over periods that overlap by half, and one axis would
  read the half-year offset as a disagreement (ADR-0011).

  Many of these series change sign -- growth in the pandemic year, the current
  account in most years -- so the stems grow both ways from a zero line, which
  keeps a deficit from reading as a short surplus.

  The building blocks are shared by the indicator page and the Economy hub,
  so the two cannot drift apart.
*/

// An indicator page sets its own accent; the Economy hub keeps the topic's.
const ACCENT = `var(--story-accent, ${topicColor("economy")})`;
const MINUS = "\u2212";

/** A figure as the page writes it, with a real minus sign before the symbol:
 *  "−Rs 1.5tn", "−2.4%", never "Rs -1.5tn". */
export function fiscalValue(v: number, unit: Unit | undefined) {
  const text = exactValue(Math.abs(v), unit);
  return v < 0 ? `${MINUS}${text}` : text;
}

/** The table's precision: millions for money, one decimal for a rate. */
function tableValue(v: number, unit: Unit | undefined) {
  if (unit?.unit_kind === "currency") {
    const m = formatNumber(Math.round(Math.abs(v) / 1e6));
    return v < 0 ? `${MINUS}${m}` : m;
  }
  return v < 0 ? `${MINUS}${Math.abs(v).toFixed(1)}` : v.toFixed(1);
}

function tableHeading(unit: Unit | undefined) {
  if (unit?.unit_id.startsWith("npr_")) return "Rs million";
  if (unit?.unit_id.startsWith("usd_")) return "US$ million";
  return unit?.symbol ?? unit?.name_en ?? "Value";
}

const statusWord = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const when = (p: FiscalPoint) =>
  p.status === "actual" ? p.label : `${p.label} · ${p.status}`;

/**
 * The producer, then any credit the source's terms require in their own words:
 * "National Statistics Office. Asian Development Bank: Key Indicators Database
 * Online (https://kidb.adb.org), accessed 2026-12-21". ADB's KIDB terms ask
 * for that citation wherever its data is used, so "via Asian Development Bank"
 * would not meet them. Other indirect copies keep "via", which no terms ask
 * to be replaced.
 */
export function fiscalSource(series: FiscalSeries) {
  const s = producerOf(series.latest.datasetId);
  if (!s) return "Attribution unavailable";
  const credit = requiredCredit(s);
  if (credit) return `${s.publisher}. ${credit}`;
  return s.acquired_indirectly && s.acquired_from !== s.publisher
    ? `${s.publisher}, via ${s.acquired_from}`
    : s.publisher;
}

/** One stem per fiscal year, from a zero line. A provisional year is hollow. */
export function FiscalYearStems({
  years,
  unit,
  label,
}: {
  years: { label: string; value: number; status: string; periodStart: string }[];
  unit: Unit | undefined;
  label: string;
}) {
  return (
    <div className="dn-chart">
      <Timeline
        name={label}
        style="stems"
        nominal={unit?.unit_kind === "currency"}
        status="actual"
        points={years.map((y) => ({
          label: y.label,
          status: y.status,
          year: Number(y.periodStart.slice(0, 4)),
          value: y.value,
          text: fiscalValue(y.value, unit),
        }))}
      />
    </div>
  );
}

/** One sentence from the data: the newest year, and the range it sits in. */
function findingOf(s: FiscalSeries, unit: Unit | undefined) {
  const latest = `${fiscalValue(s.latest.value, unit)} in ${when(s.latest)}, the newest year published.`;
  if (s.years.length < 3) return latest;
  const lo = s.years.reduce((a, b) => (b.value < a.value ? b : a));
  const hi = s.years.reduce((a, b) => (b.value > a.value ? b : a));
  return `${latest} Across the ${s.years.length} fiscal years shown it ranged from ${fiscalValue(lo.value, unit)} in ${lo.label} to ${fiscalValue(hi.value, unit)} in ${hi.label}.`;
}

function aboutOf(ind: Indicator, unit: Unit | undefined) {
  const year =
    "Nepal's fiscal year runs from mid-July to mid-July; each stem is one fiscal year.";
  if (unit?.unit_id === "npr_current")
    return `${year} Rupees at the prices of their own year, so a change between years mixes real change with inflation.`;
  if (unit?.unit_id === "usd_current")
    return `${year} US dollars at the prices and exchange rate of their own year.`;
  return ind.is_additive
    ? year
    : `${year} A rate or a share: years are compared, never added together.`;
}

export function FiscalSeriesChart({
  indicator: ind,
  series,
  unit,
  title,
}: {
  indicator: Indicator;
  series: FiscalSeries;
  unit: Unit | undefined;
  title?: string;
}) {
  const name = ind.short_name_en ?? ind.name_en;
  const heading = tableHeading(unit);
  const partsAt = (start: string) =>
    series.parts.map((p) => {
      const v = p.years.find((y) => y.periodStart === start);
      return v ? tableValue(v.value, unit) : "–";
    });
  return (
    <ChartFrame
      title={title ?? `${name} by fiscal year`}
      finding={findingOf(series, unit)}
      accent={ACCENT}
      source={fiscalSource(series)}
      status={series.years.every((y) => y.status === "actual") ? "Actual" : undefined}
      about={aboutOf(ind, unit)}
      table={
        <KitTable
          caption={`${ind.name_en}, Nepal, by fiscal year${series.parts.length ? ", overall and by group" : ""} (${heading})`}
          columns={[
            { label: "Fiscal year" },
            {
              label: series.parts.length ? `Overall (${heading})` : heading,
              numeric: true,
            },
            ...series.parts.map((p) => ({ label: p.name, numeric: true })),
            { label: "Status" },
          ]}
          rows={series.years.map((y) => ({
            key: y.periodStart,
            cells: [
              y.label,
              tableValue(y.value, unit),
              ...partsAt(y.periodStart),
              statusWord(y.status),
            ],
          }))}
        />
      }
    >
      <FiscalYearStems
        years={series.years}
        unit={unit}
        label={`${ind.name_en}, Nepal, by fiscal year`}
      />
    </ChartFrame>
  );
}

/** The series and its unit, ready for a chart; null when it is not one. */
export async function fiscalChartData(indicatorId: string) {
  const [series, inds, us] = await Promise.all([
    fiscalSeriesFor(indicatorId),
    indicators(),
    units(),
  ]);
  const indicator = inds.find((i) => i.indicator_id === indicatorId);
  if (!series || !indicator) return null;
  return {
    indicator,
    series,
    unit: englishUnit(us.find((u) => u.unit_id === series.unitId)),
  };
}

/**
 * The Economy hub's fiscal-year module: a few national series, side by side,
 * each linked to its own page for the rest.
 */
export async function FiscalSeriesSection({
  charts: wanted,
  title,
  sub,
}: {
  /** Each series with the short title it is drawn under. */
  charts: { id: string; title: string }[];
  title: string;
  sub: string;
}) {
  const charts = (
    await Promise.all(
      wanted.map(async (w) => {
        const data = await fiscalChartData(w.id);
        return data && { ...data, title: w.title };
      }),
    )
  ).filter((c): c is NonNullable<typeof c> => c != null);
  if (!charts.length) return null;
  return (
    <Section id="fiscal" title={title} sub={sub}>
      <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
        {charts.map((c) => (
          <FiscalSeriesChart key={c.indicator.indicator_id} {...c} />
        ))}
      </div>
    </Section>
  );
}
