import { places, type Place } from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { rupees } from "@/lib/budget";
import {
  PROVINCE_SPENDING_SOURCE as SOURCE,
  provinceSpendingFor,
  type ProvinceSpending,
  type SpendingYear,
} from "@/lib/province-spending";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { GdpProvinceBars } from "@/components/economy/GdpSection";

/*
  Province government spending by function (COFOG), from FCGO's annex 2.7.

  One question per chart: what a province spends on (bars by function, one
  year), and how the provinces compare in size (ranked totals). The years
  are in the Table tab, in rupees of their own year: no growth rate is
  stated, because nothing here is adjusted for inflation.
*/

const ACCENT = readerBlue;
const STATUS = "Actual spending";
const LINK = {
  href: "/indicators/province-government-expenditure/",
  label: "All provinces",
};

const pct = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`;

function About() {
  return (
    <>
      Functions follow the UN&rsquo;s COFOG classification, as FCGO prints it. General
      public services include grants the province passes to local governments, which
      count again in their own spending, so never add the two. Loans and other financial
      assets are left out. Rupees of each year, not adjusted for inflation.
    </>
  );
}

/** "Rs 9.1 bn": rupees short enough to sit on a bar's line. */
function shortRupees(n: number): string {
  return rupees(n).replace(" billion", " bn").replace(" million", " m");
}

/** Functions as bars, largest first: name, bar, share, rupees. A function
    with nothing spent is left to the table. */
function FunctionBars({ year, label }: { year: SpendingYear; label: string }) {
  const max = year.functions[0]?.value || 1;
  return (
    <ol className="m-0 list-none space-y-3 p-0 sm:space-y-2" aria-label={label}>
      {year.functions
        .filter((f) => f.value > 0)
        .map((f) => (
          <li
            key={f.id}
            className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[13rem_1fr_auto]"
          >
            <span className="text-ink text-[13px] leading-tight">{f.name}</span>
            <div
              className="col-span-2 row-start-2 h-3 min-w-0 sm:col-span-1 sm:row-start-auto sm:h-4"
              aria-hidden="true"
            >
              <div
                className="h-full"
                style={{
                  width: `${Math.max((f.value / max) * 100, 0.5)}%`,
                  background: ACCENT,
                }}
              />
            </div>
            <span className="tabular text-right text-[12px] whitespace-nowrap">
              <span className="text-ink">{pct(f.value, year.total)}</span>
              <span className="text-ink-faint"> · {shortRupees(f.value)}</span>
            </span>
          </li>
        ))}
    </ol>
  );
}

function YearsTable({
  spending,
  caption,
}: {
  spending: ProvinceSpending;
  caption: string;
}) {
  const latest = spending.latest;
  const at = (y: SpendingYear, id: string) =>
    y.functions.find((f) => f.id === id)?.value;
  return (
    <KitTable
      caption={caption}
      minWidth="min-w-[36rem]"
      columns={[
        { label: "Function" },
        ...spending.years.map((y) => ({ label: y.label, numeric: true })),
        { label: `Share, ${latest.label}`, numeric: true },
      ]}
      rows={[
        ...latest.functions.map((f) => ({
          key: f.id,
          cells: [
            f.name,
            ...spending.years.map((y) => {
              const v = at(y, f.id);
              return v === undefined ? "—" : rupees(v);
            }),
            pct(f.value, latest.total),
          ],
        })),
        {
          key: "all",
          cells: [
            "All functions",
            ...spending.years.map((y) => rupees(y.total)),
            "100%",
          ],
        },
      ]}
      highlight="all"
    />
  );
}

async function provinceRows() {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const rows = await Promise.all(
    all
      .filter((p) => p.place_type === "province")
      .map(async (p) => ({
        place: p,
        spending: await provinceSpendingFor(p.place_id),
      })),
  );
  return {
    byId,
    rows: rows.filter(
      (r): r is { place: Place; spending: ProvinceSpending } => r.spending != null,
    ),
  };
}

function ProvinceTotals({
  rows,
  byId,
  focusId,
  label,
}: {
  rows: { place: Place; spending: ProvinceSpending }[];
  byId: Map<string, Place>;
  focusId?: string;
  label: string;
}) {
  const latest = rows[0].spending.latest.label;
  const ranked = [...rows].sort(
    (a, b) => b.spending.latest.total - a.spending.latest.total,
  );
  return (
    <ChartFrame
      title={`Spending by province, ${latest}`}
      accent={ACCENT}
      source={SOURCE}
      status={STATUS}
      about={<About />}
      table={
        <KitTable
          caption={`Spending by each province government, ${latest}`}
          columns={[
            { label: "Province" },
            ...rows[0].spending.years.map((y) => ({ label: y.label, numeric: true })),
          ]}
          rows={ranked.map((r) => ({
            key: r.place.place_id,
            cells: [r.place.name_en, ...r.spending.years.map((y) => rupees(y.total))],
          }))}
          highlight={focusId}
          minWidth="min-w-[28rem]"
        />
      }
    >
      <GdpProvinceBars
        rows={ranked.map((r) => ({
          placeId: r.place.place_id,
          name: r.place.name_en,
          href: hrefOf(r.place, byId),
          value: r.spending.latest.total,
        }))}
        focusId={focusId}
        label={label}
      />
    </ChartFrame>
  );
}

/** On a province's page. */
export async function PlaceProvinceSpending({ place }: { place: Place }) {
  if (place.place_type !== "province") return null;
  const own = await provinceSpendingFor(place.place_id);
  if (!own) return null;
  const { rows, byId } = await provinceRows();
  const y = own.latest;
  const top = y.functions[0];
  return (
    <Section
      id="province-spending"
      title="Province spending"
      preview={{
        text: `The province government spent ${rupees(y.total)} in ${y.label}.`,
      }}
      link={LINK}
    >
      <ChartFrame
        title={`By function, ${y.label}`}
        finding={`${top.name} took the largest share, ${pct(top.value, y.total)}.`}
        accent={ACCENT}
        source={SOURCE}
        status={STATUS}
        about={<About />}
        table={
          <YearsTable
            spending={own}
            caption={`Spending by ${place.name_en}'s province government, by function`}
          />
        }
      >
        <FunctionBars
          year={y}
          label={`${place.name_en} province government spending by function, ${y.label}`}
        />
      </ChartFrame>
      {rows.length === 7 && (
        <ProvinceTotals
          rows={rows}
          byId={byId}
          focusId={place.place_id}
          label={`Provinces by government spending, ${y.label}; ${place.name_en} is this page's province`}
        />
      )}
    </Section>
  );
}

/** On the Government & Budgets topic, and the indicator's own page. */
export async function ProvinceSpendingSection({
  title = "Province spending",
}: { title?: string } = {}) {
  const all = await places();
  const nepal = all.find((p) => p.place_type === "country");
  const together = nepal && (await provinceSpendingFor(nepal.place_id));
  if (!together) return null;
  const { rows, byId } = await provinceRows();
  const y = together.latest;
  const top = y.functions[0];
  return (
    <Section
      id="province-spending"
      title={title}
      sub={`The seven province governments spent ${rupees(y.total)} in ${y.label}.`}
    >
      <div className="grid gap-12 lg:grid-cols-2">
        <ChartFrame
          title={`By function, all provinces, ${y.label}`}
          finding={`${top.name} took the largest share, ${pct(top.value, y.total)}.`}
          accent={ACCENT}
          source={SOURCE}
          status={STATUS}
          about={<About />}
          table={
            <YearsTable
              spending={together}
              caption="Spending by the seven province governments together, by function"
            />
          }
        >
          <FunctionBars
            year={y}
            label={`Spending by the seven province governments together, by function, ${y.label}`}
          />
        </ChartFrame>
        {rows.length === 7 && (
          <ProvinceTotals
            rows={rows}
            byId={byId}
            label={`Provinces by government spending, ${y.label}`}
          />
        )}
      </div>
    </Section>
  );
}
