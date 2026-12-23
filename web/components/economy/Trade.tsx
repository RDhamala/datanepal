import { fiscalSeriesFor, tradeSplitFor, type TradeSplit } from "@/lib/data";
import { rupees } from "@/lib/budget";
import { formatNumber } from "@/lib/format";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { fiscalSource } from "@/components/economy/FiscalSeries";
import { GoodsBars, PartnerShares } from "@/components/economy/TradeParts";
import "@/app/(en)/charts.css";

/*
  What Nepal buys and sells abroad, and with whom: NRB's customs-based
  merchandise trade. Shared by the export, import and trade balance indicator
  pages and the Economy hub.
*/

const EXPORTS = "merchandise_exports_npr";
const IMPORTS = "merchandise_imports_npr";

const WORDS: Record<
  string,
  { goods?: string; partners: string; of: string; note?: string; about: string }
> = {
  [EXPORTS]: {
    goods: "What Nepal sells abroad",
    partners: "Where exports go",
    of: "exports",
    note: "Goods made from imported materials count in full, such as soybean oil made from imported crude oil.",
    about: "Exports are valued as they leave Nepal, without onward freight.",
  },
  [IMPORTS]: {
    goods: "What Nepal buys from abroad",
    partners: "Where imports come from",
    of: "imports",
    about: "Imports are valued as they arrive, with freight and insurance included.",
  },
  merchandise_trade_balance_npr: {
    partners: "Where the trade deficit arises",
    of: "the deficit",
    about:
      "The balance is exports less imports. Imports include freight and insurance and exports do not.",
  },
};

const pct = (v: number, whole: number) => `${((100 * v) / whole).toFixed(1)}%`;
const million = (v: number | null) =>
  v == null
    ? "–"
    : v > 0 && v < 5e5
      ? "<1"
      : `${v < 0 ? "\u2212" : ""}${formatNumber(Math.round(Math.abs(v) / 1e6))}`;
const statusOf = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function TradeGoodsChart({
  id,
  trade,
  source,
}: {
  id: string;
  trade: TradeSplit;
  source: string;
}) {
  const words = WORDS[id];
  const { goods, latest, partners } = trade;
  const [first, second] = goods;
  return (
    <ChartFrame
      title={`${words.goods}, ${latest.label}`}
      finding={`The largest kind was ${first.name.toLowerCase()} (${pct(first.value, latest.value)}), then ${second.name.toLowerCase()} (${pct(second.value, latest.value)}).${words.note ? ` ${words.note}` : ""}`}
      accent={readerBlue}
      source={source}
      status={statusOf(latest.status)}
      about={`${words.about} Kinds of goods are the ten sections of the Standard International Trade Classification.`}
      table={
        <KitTable
          caption={`${words.goods}, by partner, ${latest.label} (Rs million)`}
          columns={[
            { label: "Kind of goods" },
            { label: "Total", numeric: true },
            ...partners.map((p) => ({ label: p.name, numeric: true })),
          ]}
          rows={goods.map((g) => ({
            key: g.memberId,
            cells: [
              g.name,
              million(g.value),
              ...g.byPartner.map((p) => million(p.value)),
            ],
          }))}
        />
      }
    >
      <GoodsBars rows={goods} whole={latest.value} />
    </ChartFrame>
  );
}

export function TradePartnersChart({
  id,
  trade,
  source,
}: {
  id: string;
  trade: TradeSplit;
  source: string;
}) {
  const words = WORDS[id];
  const { partners, latest } = trade;
  const cells = partners.flatMap((p) => p.years.map((y) => y.value));
  const sign = Math.sign(latest.value);
  // A share of a whole needs parts of one sign. A surplus with one partner
  // would need another drawing, and the build should say so.
  if (cells.some((v) => v !== 0 && Math.sign(v) !== sign))
    throw new Error(`${id}: partners differ in sign, so shares mean nothing`);
  const years = partners[0].years.map((y, i) => ({
    label: y.label,
    status: y.status,
    values: partners.map((p) => p.years[i].value),
  }));
  const newest = years.at(-1)!;
  const india = newest.values[0];
  return (
    <ChartFrame
      title={`${words.partners}, ${years[0].label} to ${newest.label}`}
      finding={`${partners[0].name} accounted for ${pct(india, latest.value)} of ${words.of} in ${newest.label}, or ${rupees(Math.abs(india))}.`}
      accent={readerBlue}
      source={source}
      about={`${words.about} Nepal Rastra Bank names India and China and groups every other country.`}
      table={
        <KitTable
          caption={`${words.partners}, by fiscal year (Rs million)`}
          columns={[
            { label: "Fiscal year" },
            ...partners.map((p) => ({ label: p.name, numeric: true })),
            { label: "Status" },
          ]}
          rows={years.map((y) => ({
            key: y.label,
            cells: [y.label, ...y.values.map(million), statusOf(y.status)],
          }))}
        />
      }
    >
      <PartnerShares
        label={`${words.partners}, share by fiscal year`}
        partners={partners.map((p) => p.name)}
        years={years
          .map((y) => ({
            label: y.label,
            note: y.status === "actual" ? undefined : y.status,
            values: y.values.map(Math.abs),
          }))
          .reverse()}
      />
    </ChartFrame>
  );
}

/** The Economy hub's trade module: what Nepal buys, beside what it sells. */
export async function TradeSection() {
  const [imports, exports, bought, sold] = await Promise.all([
    fiscalSeriesFor(IMPORTS),
    fiscalSeriesFor(EXPORTS),
    tradeSplitFor(IMPORTS),
    tradeSplitFor(EXPORTS),
  ]);
  if (!imports || !exports || !bought || !sold) return null;
  const year = imports.latest.label;
  const status =
    imports.latest.status === "actual" ? "" : ` (${imports.latest.status})`;
  const times = (imports.latest.value / exports.latest.value).toFixed(1);
  return (
    <Section
      id="trade"
      title="Trade in goods"
      sub={`Nepal imported goods worth ${rupees(imports.latest.value)} in ${year}${status} and exported ${rupees(exports.latest.value)}. Imports were ${times} times exports.`}
      link={{
        href: "/indicators/merchandise-trade-balance-npr/",
        label: "Trade balance",
      }}
    >
      <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
        <TradeGoodsChart id={IMPORTS} trade={bought} source={fiscalSource(imports)} />
        <TradeGoodsChart id={EXPORTS} trade={sold} source={fiscalSource(exports)} />
      </div>
    </Section>
  );
}
