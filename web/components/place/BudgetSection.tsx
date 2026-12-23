import type { Place } from "@/lib/data";
import {
  budgetFor,
  householdPopulation,
  GRANT_TYPES,
  type Budget,
  type BudgetYear,
  type GrantType,
} from "@/lib/data";
import { grantsToSpending, releaseCaveat, rupees, shareOf } from "@/lib/budget";
import { FCGO_STATEMENTS, MOF_BOOKS } from "@/lib/budget-documents";
import type { LocalUnitRow } from "@/lib/editorial";
import type { Unit } from "@/lib/types";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PartsBar } from "@/components/kit/PartsBar";
import { RankSwitch, type RankMeasure } from "@/components/kit/RankSwitch";
import { Section } from "@/components/kit/Section";
import { QuickStat, QuickStatRow } from "@/components/kit/Stats";
import { topicColor, topicRamp } from "@/components/kit/topic";

/*
  Federal grants on a place page: what the Ministry of Finance allocated, and
  what FCGO's accounts show was released (ADR-0011). Below them, what the
  local governments spent from all their sources, also from FCGO.

  Every period is a fiscal year labelled by formatPeriod ("FY 2082/83"), and
  every figure says whether it is an allocation or a release, because the two
  are the same flow at different stages and must never read as one number.

  Spending is a different quantity again: it includes own revenue, shared
  revenue and provincial grants, so nationally it is far larger than the
  federal grants released. It therefore gets its own block, not a third bar
  on the grants chart, where it would read as grant money spent. The one
  comparison drawn is a ratio of sizes -- grants released as a share of
  spending -- stated as that, not as "funded by".
*/

const ACCENT = `var(--story-accent, ${topicColor("government")})`;
const MOF = "Ministry of Finance";
const FCGO = "Financial Comptroller General Office";

const GRANT_NAME: Record<GrantType, string> = {
  equalization: "Equalization",
  conditional: "Conditional",
  special: "Special",
  complementary: "Complementary",
};

export const PERCENT: Unit = {
  unit_id: "percent_released",
  unit_kind: "ratio",
  symbol: "%",
  name_en: "percent of allocation released",
  currency_code: null,
  price_basis: null,
};

export { grantsToSpending, rupees, shareOf };

/** Rs 19,345: per-person sums are small enough to print in full. */
const rupeesExact = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;

/*
  Spending per person: the latest year's total spending ÷ people living in
  households at the 2021 census. Every place is measured against the same
  census, so a ranking compares like with like; but the census is three
  fiscal years older than the spending, and a fast-growing place reads high.
*/
const perPersonOf = async (placeId: string, b: Budget | null) => {
  const spent = b?.spentYear?.spent;
  const people = await householdPopulation(placeId);
  return spent && people ? { value: spent / people, people } : null;
};

const SPENDING_SHARE: Unit = {
  ...PERCENT,
  unit_id: "percent_of_spending",
  name_en: "federal grants released as a percent of total spending",
};

export async function BudgetSection({
  place,
  ancestors,
  peers,
  peerNoun,
  compact = false,
  parentName,
  isLocal,
}: {
  place: Place;
  /** Nearest first: district, province, Nepal. */
  ancestors: Place[];
  /** The places to rank this one among: its children, or its siblings. */
  peers: Pick<LocalUnitRow, "placeId" | "name" | "href">[] | null;
  /** Plural, lower case: "local governments", "districts". */
  peerNoun: string;
  compact?: boolean;
  parentName?: string;
  isLocal: boolean;
}) {
  const budget = await budgetFor(place.place_id);
  if (!budget) return null;
  const latest = budget.years.at(-1)!;
  const rel = budget.releasedYear;
  const share = shareOf(budget);
  const caveat = rel ? releaseCaveat(place.place_id, rel) : null;
  // Whether the newest allocation already has its release.
  const latestComplete = rel != null && rel.periodStart === latest.periodStart;
  const spentYear = budget.spentYear;
  const toSpending = grantsToSpending(budget);
  const noRelease = (y: BudgetYear) =>
    y.label === "FY 2080/81"
      ? "Municipal breakdown unavailable"
      : "Not yet in this series";

  const ancestorBudgets = await Promise.all(
    ancestors.map(async (a) => ({ place: a, budget: await budgetFor(a.place_id) })),
  );
  const lineageOf = (f: (b: Budget | null) => number | null) =>
    ancestorBudgets
      .map(({ place, budget }) => ({ place, share: f(budget) }))
      .filter((l): l is { place: Place; share: number } => l.share != null)
      .map((l) => ({
        label: l.place.place_type === "country" ? "Nepal" : l.place.name_en,
        value: l.share,
      }));

  const perPerson = await perPersonOf(place.place_id, budget);
  const perPersonLineage = (
    await Promise.all(
      ancestorBudgets.map(async ({ place, budget }) => ({
        place,
        pp:
          budget?.spentYear?.label === spentYear?.label
            ? await perPersonOf(place.place_id, budget)
            : null,
      })),
    )
  )
    .filter((l) => l.pp != null)
    .map(({ place, pp }) => ({
      label: place.place_type === "country" ? "Nepal" : place.name_en,
      value: pp!.value,
      text: rupeesExact(pp!.value),
    }));
  // Both rankings measure the same places, so the places are fetched and
  // written once and each measure is a column of numbers beside them.
  const peerFigures = peers
    ? await Promise.all(
        peers.map(async (r) => {
          const b = await budgetFor(r.placeId);
          const pp =
            spentYear && b?.spentYear?.label === spentYear.label
              ? await perPersonOf(r.placeId, b)
              : null;
          const sh = rel && b?.releasedYear?.label === rel.label ? shareOf(b) : null;
          return { r, pp: pp ? Math.round(pp.value) : null, sh };
        }),
      )
    : [];
  const measures: RankMeasure[] = [];
  const peersOf = isLocal ? parentName : place.name_en;
  if (spentYear && peerFigures.filter((f) => f.pp != null).length > 1)
    measures.push({
      key: "per-person",
      tab: "Per person",
      title: `Spending per person across the ${peerNoun} of ${peersOf}, ${spentYear.label}`,
      note: "Spending from all sources ÷ 2021 census household population.",
      label: `The ${peerNoun} of ${peersOf}, by spending per person, ${spentYear.label}`,
      values: peerFigures.map((f) => f.pp),
      format: "rupees",
    });
  if (rel && peerFigures.filter((f) => f.sh != null).length > 1)
    measures.push({
      key: "released",
      tab: "Share released",
      title: `Share of allocation released across the ${peerNoun} of ${peersOf}, ${rel.label}`,
      note: "Releases can exceed 100% of the original allocation after budget revisions.",
      label: `The ${peerNoun} of ${peersOf}, by share of federal grant allocation released, ${rel.label}`,
      unit: PERCENT,
      // Tenths are all the list prints; the rest is payload.
      values: peerFigures.map((f) =>
        f.sh == null ? null : Math.round(f.sh * 10) / 10,
      ),
    });

  // Scaled to the larger of allocation and release, so a release above its
  // allocation is drawn longer, not clipped at the frame.
  const max = Math.max(
    ...budget.years.flatMap((y) => [y.allocated, y.released ?? 0]),
    1,
  );
  const grants = GRANT_TYPES.filter((g) => latest.byGrant[g] > 0).map((g) => ({
    label: GRANT_NAME[g],
    value: latest.byGrant[g],
  }));
  const classes = [
    { label: "Current", value: latest.current },
    { label: "Capital", value: latest.capital },
  ];
  const pct = (v: number, of: number) =>
    of > 0 ? `${((v / of) * 100).toFixed(1)}%` : "—";

  // On a place profile this chart leads the topic, ahead of the headline
  // figures; it carries the allocation/release split year by year.
  const allocChart = (
    <ChartFrame
      title="Allocated and released, by fiscal year"
      finding={
        rel && share != null
          ? caveat?.shareOfFcgoBudget != null
            ? `${share.toFixed(1)}% of MoF's ${rel.label} allocation released; ${caveat.shareOfFcgoBudget.toFixed(1)}% of FCGO's.`
            : `${share.toFixed(1)}% of the original ${rel.label} allocation was released.`
          : undefined
      }
      accent={ACCENT}
      source={`${MOF} (allocation) · ${FCGO} (release)`}
      status="Allocations and actual releases, never summed"
      about="An allocation is what the federal budget assigned at the start of the year. A release is what left the federal treasury for these local governments during it, from FCGO's consolidated financial statement. FCGO reports a national release for FY 2080/81. Its scanned ledger has no verified municipal breakdown here. A missing release is not zero."
      table={
        <KitTable
          caption={`Federal grants to ${isLocal ? place.name_en : `the local governments of ${place.name_en}`}, by fiscal year, in rupees`}
          minWidth="min-w-[28rem]"
          columns={[
            { label: "Fiscal year" },
            { label: "Allocated", numeric: true },
            { label: "Released", numeric: true },
            { label: "Share released", numeric: true },
          ]}
          rows={budget.years.map((y) => ({
            key: y.label,
            cells: [
              y.label,
              rupees(y.allocated),
              y.released != null ? rupees(y.released) : noRelease(y),
              y.released != null ? pct(y.released, y.allocated) : "Not calculated",
            ],
          }))}
        />
      }
    >
      <ul className="space-y-5">
        {budget.years.map((y) => (
          <li key={y.label}>
            <p className="text-ink mb-1.5 text-[13px] font-semibold">{y.label}</p>
            <div
              role="img"
              aria-label={`${y.label}: allocated ${rupees(y.allocated)}${y.released != null ? `, released ${rupees(y.released)}` : `, release data · ${noRelease(y).toLowerCase()}`}`}
              className="space-y-1"
            >
              <Bar
                width={y.allocated / max}
                hollow
                label={`Allocated ${rupees(y.allocated)}`}
              />
              {y.released != null ? (
                <Bar
                  width={y.released / max}
                  label={`Released ${rupees(y.released)}`}
                />
              ) : (
                <p className="text-ink-faint text-[12px]">{noRelease(y)}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ul className="mt-5 flex gap-5 text-[12px]" aria-hidden="true">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 border-[1.5px]" style={{ borderColor: ACCENT }} />
          <span className="text-ink-soft">Allocated</span>
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4" style={{ background: ACCENT }} />
          <span className="text-ink-soft">Released</span>
        </li>
      </ul>
      <p className="text-ink-soft mt-5 text-[13px] leading-relaxed">
        Source PDFs:{" "}
        {(
          [
            ["MoF", MOF_BOOKS, () => true],
            ["FCGO", FCGO_STATEMENTS, (y: BudgetYear) => y.released != null],
          ] as const
        ).map(([who, docs, keep], i) => (
          <span key={who}>
            {i > 0 && " · "}
            {who}{" "}
            {budget.years
              .filter((y) => docs[y.label] && keep(y))
              .map((y, j) => (
                <span key={y.label}>
                  {j > 0 && ", "}
                  <a href={docs[y.label]} rel="noopener noreferrer">
                    {y.label.replace("FY ", "")}
                  </a>
                </span>
              ))}
          </span>
        ))}
      </p>
      {budget.years.some((y) => releaseCaveat(place.place_id, y)) && (
        <ul className="text-ink-soft mt-3 max-w-prose space-y-1 text-[13px] leading-relaxed">
          {budget.years.map((y) => {
            const note = releaseCaveat(place.place_id, y);
            return note ? (
              <li key={y.label}>
                <span className="text-ink font-semibold">{y.label}.</span> {note.text}
              </li>
            ) : null;
          })}
        </ul>
      )}
    </ChartFrame>
  );

  return (
    <Section
      id="budget"
      preview={
        !compact
          ? undefined
          : {
              topic: "government",
              text: `${rupees(latest.allocated)} in federal grants allocated ${isLocal ? "to this local government" : "to local governments here"} for ${latest.label}.`,
            }
      }
      title={compact ? "Budget" : "Allocation and release"}
      sub={
        place.place_type === "country"
          ? "Grants to local governments, by fiscal year (mid-July to mid-July)."
          : isLocal
            ? "Federal grants allocated and released, and total spending, by fiscal year."
            : `Summed over ${place.name_en}'s local governments, by fiscal year.`
      }
    >
      {/*
        The latest allocation and the last complete comparison are kept
        apart. FCGO publishes a year's release only after the year closes, so
        the newest allocation (FY 2082/83) has none yet, and putting it in one
        row with FY 2081/82's release and share read as one year's story.
        Share released is computed only from same-year, unrounded amounts
        (shareOf), and is not capped: more than 100% is a real outcome.
      */}
      {compact && allocChart}
      <div className="mb-14 space-y-10">
        <QuickStatRow>
          <QuickStat
            label={latestComplete ? "Allocated" : "Latest verified allocation"}
            value={latest.allocated}
            text={rupees(latest.allocated)}
            when={`${latest.label} · allocation`}
            accent={ACCENT}
            extra={
              latestComplete ? undefined : `Release ${noRelease(latest).toLowerCase()}`
            }
          />
          {latest.allocated > 0 && (
            <QuickStat
              label="For capital spending"
              value={(latest.capital / latest.allocated) * 100}
              unit={PERCENT}
              when={`${latest.label} · share of allocation`}
            />
          )}
          {latestComplete && rel && rel.released != null && (
            <QuickStat
              label="Released"
              value={rel.released}
              text={rupees(rel.released)}
              when={`${rel.label} · actual release`}
            />
          )}
          {latestComplete && share != null && rel && (
            <QuickStat
              label="Share released"
              value={share}
              unit={PERCENT}
              when={`${rel.label} · release ÷ allocation`}
              compare={lineageOf(shareOf)}
              extra={
                caveat ? (
                  <span className="text-ink-soft block text-[12px] leading-snug">
                    {caveat.short}
                  </span>
                ) : undefined
              }
            />
          )}
        </QuickStatRow>
        {!latestComplete && rel && rel.released != null && (
          <div>
            <h3 className="text-ink mb-4 text-[15px] font-semibold">
              Latest year with municipal release data · {rel.label}
            </h3>
            <QuickStatRow>
              <QuickStat
                label="Allocated"
                value={rel.allocated}
                text={rupees(rel.allocated)}
                when={`${rel.label} · allocation`}
              />
              <QuickStat
                label="Released"
                value={rel.released}
                text={rupees(rel.released)}
                when={`${rel.label} · actual release`}
              />
              {share != null && (
                <QuickStat
                  label="Share released"
                  value={share}
                  unit={PERCENT}
                  when={`${rel.label} · release ÷ allocation`}
                  compare={lineageOf(shareOf)}
                  extra={
                    caveat ? (
                      <span className="text-ink-soft block text-[12px] leading-snug">
                        {caveat.short}
                      </span>
                    ) : undefined
                  }
                />
              )}
            </QuickStatRow>
          </div>
        )}
      </div>

      <div className={compact ? "max-w-3xl" : "grid gap-x-14 gap-y-16 lg:grid-cols-2"}>
        {!compact && allocChart}

        <ChartFrame
          title={`What the ${latest.label} allocation is for`}
          finding={
            grants[0]
              ? `${pct(Math.max(...grants.map((g) => g.value)), latest.allocated)} is ${grants.reduce((a, b) => (b.value > a.value ? b : a)).label.toLowerCase()} grant.`
              : undefined
          }
          accent={ACCENT}
          source={MOF}
          status={`${latest.label} · allocation`}
          about="Equalization grants are untied, by formula. Conditional grants fund programmes the federal government specifies. Special grants fund particular projects, and complementary grants match local capital projects. Current spending runs services; capital spending builds."
          table={
            <KitTable
              caption={`${latest.label} allocation to ${isLocal ? place.name_en : `the local governments of ${place.name_en}`}, by grant type and by spending class`}
              columns={[
                { label: "Part" },
                { label: "Allocated", numeric: true },
                { label: "Share", numeric: true },
              ]}
              rows={[...grants, ...classes].map((p) => ({
                key: p.label,
                cells: [p.label, rupees(p.value), pct(p.value, latest.allocated)],
              }))}
            />
          }
        >
          <div className="space-y-6">
            <div>
              <p className="text-ink mb-2 text-[13px] font-semibold">By grant type</p>
              <PartsBar
                label={`${latest.label} allocation by grant type`}
                parts={[...grants].sort((a, b) => b.value - a.value)}
                total={latest.allocated}
                ramp={topicRamp("government")}
              />
            </div>
            <div>
              <p className="text-ink mb-2 text-[13px] font-semibold">
                By spending class
              </p>
              <PartsBar
                label={`${latest.label} allocation by spending class`}
                parts={classes}
                total={latest.allocated}
                ramp={topicRamp("government")}
              />
            </div>
          </div>
        </ChartFrame>
      </div>

      {spentYear && spentYear.spent != null && (
        <div className="mt-16">
          <h3 className="text-ink mb-1 text-[15px] font-semibold">
            What {isLocal ? place.name_en : `the local governments of ${place.name_en}`}{" "}
            spent, {spentYear.label}
          </h3>
          <p className="text-ink-faint mb-6 max-w-3xl text-[12px]">
            All sources: own revenue, shared revenue and federal and provincial grants.
          </p>
          <QuickStatRow>
            <QuickStat
              label="Spent, all sources"
              value={spentYear.spent}
              text={rupees(spentYear.spent)}
              when={`${spentYear.label} · actual expenditure`}
              accent={ACCENT}
            />
            {toSpending != null && spentYear.released != null && (
              <QuickStat
                label="Federal grants released ÷ total spending"
                value={toSpending}
                unit={SPENDING_SHARE}
                when={`${spentYear.label} · release ÷ expenditure`}
                extra={`${rupees(spentYear.released)} released, ${rupees(spentYear.spent)} spent${toSpending > 100 ? " · releases exceeded total spending that year" : ""}`}
                compare={lineageOf(grantsToSpending)}
              />
            )}
            {perPerson && (
              <QuickStat
                label="Spent per person"
                value={perPerson.value}
                text={rupeesExact(perPerson.value)}
                when={`${spentYear.label} spending ÷ 2021 census`}
                extra={`${rupees(spentYear.spent)} across ${Math.round(perPerson.people).toLocaleString("en-US")} people living in households`}
                compare={perPersonLineage}
              />
            )}
          </QuickStatRow>
          {budget.spending.length > 1 && (
            <div className="mt-12 max-w-xl">
              <ChartFrame
                title="Spent, by fiscal year"
                accent={ACCENT}
                source={FCGO}
                status="Actual expenditure, all sources"
                about="Total expenditure from each year's consolidated financial statement, schedule 4.1. In rupees of each year, so a rise from one year to the next mixes real change with inflation."
                table={
                  <KitTable
                    caption={`Total spending by ${isLocal ? place.name_en : `the local governments of ${place.name_en}`}, by fiscal year, in rupees`}
                    columns={[
                      { label: "Fiscal year" },
                      { label: "Spent", numeric: true },
                    ]}
                    rows={budget.spending.map((y) => ({
                      key: y.label,
                      cells: [y.label, rupees(y.spent)],
                    }))}
                  />
                }
              >
                <ul className="space-y-3">
                  {budget.spending.map((y) => (
                    <li key={y.label}>
                      <p className="text-ink mb-1 text-[13px] font-semibold">
                        {y.label}
                      </p>
                      <div
                        role="img"
                        aria-label={`${y.label}: spent ${rupees(y.spent)}`}
                      >
                        <Bar
                          width={
                            y.spent / Math.max(...budget.spending.map((s) => s.spent))
                          }
                          label={`Spent ${rupees(y.spent)}`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </ChartFrame>
            </div>
          )}
        </div>
      )}

      {measures.length > 0 && (
        <div className="mt-16 max-w-3xl">
          <RankSwitch
            places={peerFigures.map(({ r }) => ({
              id: r.placeId,
              name: r.name,
              href: r.href,
            }))}
            measures={measures}
            focusId={place.place_id}
            accent={ACCENT}
            restOnOpen
          />
        </div>
      )}

      <p className="border-line text-ink-faint mt-10 border-t pt-2 text-[12px]">
        Sources: {MOF}, intergovernmental fiscal transfer books (allocations) · {FCGO},
        consolidated financial statement (releases and expenditure). Rupees at current
        prices.
      </p>
    </Section>
  );
}

function Bar({
  width,
  hollow,
  label,
}: {
  width: number;
  hollow?: boolean;
  label: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-4 min-w-0 flex-1">
        <div
          className="h-full"
          style={{
            width: `${Math.max(width * 100, 0.5)}%`,
            background: hollow ? "transparent" : ACCENT,
            border: hollow ? `1.5px solid ${ACCENT}` : undefined,
          }}
        />
      </div>
      <span className="text-ink-soft tabular w-40 shrink-0 text-[12px]">{label}</span>
    </div>
  );
}
