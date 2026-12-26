import { producerOf } from "@/lib/data";
import { rupees } from "@/lib/budget";
import { formatNumber } from "@/lib/format";
import {
  CUSTOMS_EXPORTS,
  CUSTOMS_IMPORTS,
  customsSplitFor,
  topParts,
  type CustomsSplit,
  type TradePart,
} from "@/lib/customs-trade";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { GoodsBars } from "@/components/economy/TradeParts";
import "@/app/(en)/charts.css";

/*
  Trading partners and kinds of goods, from the Department of Customs: the
  largest ten of each, for the newest fiscal year so far. Ranked bars, the
  rest pooled into one row so the bars still add up to the whole. The table
  under each chart has every partner or chapter.
*/

const KEEP = 10;
const WORDS = {
  [CUSTOMS_IMPORTS]: {
    partners: "Imports by country",
    goods: "Imports by kind of goods",
  },
  [CUSTOMS_EXPORTS]: {
    partners: "Exports by country",
    goods: "Exports by kind of goods",
  },
};

const million = (v: number) =>
  v > 0 && v < 5e5 ? "<1" : formatNumber(Math.round(v / 1e6));
const statusOf = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function source() {
  const s = producerOf("customs-foreign-trade");
  return s ? s.publisher : "Attribution unavailable";
}

function RankedChart({
  split,
  axis,
}: {
  split: CustomsSplit;
  axis: "partners" | "chapters";
}) {
  const words = WORDS[split.indicatorId as keyof typeof WORDS];
  const all: TradePart[] = split[axis];
  const title = axis === "partners" ? words.partners : words.goods;
  const rows = topParts(
    all,
    KEEP,
    axis === "partners" ? "All other partners" : "All other goods",
  );
  return (
    <ChartFrame
      title={`${title}, ${split.label}`}
      accent={readerBlue}
      source={source()}
      status={statusOf(split.status)}
      about={
        // Said once per pair: imports and exports sit side by side.
        split.indicatorId !== CUSTOMS_IMPORTS
          ? undefined
          : axis === "partners"
            ? "Countries as Customs names them. A few rows are groups Customs prints, such as countries each trading under Rs 100 thousand."
            : "Kinds of goods are chapters of the Harmonized System, with short names."
      }
      table={
        <KitTable
          caption={`${title}, ${split.label}, to ${split.through} (Rs million)`}
          columns={[
            { label: axis === "partners" ? "Partner" : "HS chapter" },
            { label: "Rs million", numeric: true },
          ]}
          rows={all.map((p) => ({
            key: p.memberId,
            cells: [
              axis === "partners" ? p.name : `${p.memberId.slice(2)} ${p.name}`,
              million(p.value),
            ],
          }))}
        />
      }
    >
      <GoodsBars rows={rows} whole={split.whole} />
    </ChartFrame>
  );
}

/** The Economy hub's partners module: who Nepal trades with, and in what. */
export async function CustomsTradeSection() {
  const [bought, sold] = await Promise.all([
    customsSplitFor(CUSTOMS_IMPORTS),
    customsSplitFor(CUSTOMS_EXPORTS),
  ]);
  if (!bought || !sold) return null;
  const top = bought.partners[0];
  return (
    <Section
      id="partners"
      title="Trading partners and goods"
      sub={`${top.name} supplied ${rupees(top.value)} of imports in the ${bought.label}.`}
    >
      <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
        <RankedChart split={bought} axis="partners" />
        <RankedChart split={sold} axis="partners" />
        <RankedChart split={bought} axis="chapters" />
        <RankedChart split={sold} axis="chapters" />
      </div>
      <p className="dn-note mt-8">
        Totals elsewhere on this page are NRB&rsquo;s; for the year so far they match
        Customs&rsquo;.
      </p>
    </Section>
  );
}
