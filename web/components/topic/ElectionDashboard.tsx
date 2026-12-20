import {
  constituencyResults,
  partyNationalResults,
  provinces,
  type ConstituencyResult,
} from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { getDataFor } from "@/lib/exports";
import { scriptAttrs } from "@/lib/lang";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { ScrollHint } from "@/components/kit/ScrollHint";
import { Section } from "@/components/kit/Section";
import { SeatGrid } from "@/components/prototype/SeatGrid";
import { ConstituencyFinder } from "./ConstituencyFinder";

/**
 * The national election dashboard: the 2026 House of Representatives result
 * below the seat grid, built entirely from what the ECN dataset already
 * publishes. Per-constituency pages, constituency boundaries and the PR seat
 * allocation are deliberately absent -- none of them exists in publish/dist,
 * and a dashboard must not imply data the platform does not hold. That is
 * also why no section draws a majority line: the house is 275 seats, 110 of
 * them allocated proportionally, and only the 165 direct seats are here.
 */

const name = (text: string) => <span {...scriptAttrs(text)}>{text}</span>;

/* A dash, not a zero: absent and zero teach opposite lessons. */
const dash = <span aria-label="not applicable">—</span>;

export async function ElectionDashboard({ accent }: { accent: string }) {
  const [cs, parties, provs] = await Promise.all([
    constituencyResults(),
    partyNationalResults(),
    provinces(),
  ]);
  if (!cs.length || !parties.length) return null;

  /* ------------------------------------------------- votes and seats */
  const major = parties.filter((p) => p.fptpSeats > 0 || (p.prSharePct ?? 0) >= 1);
  const minor = parties.filter((p) => !major.includes(p));
  const minorVotes = minor.reduce((s, p) => s + (p.prVotes ?? 0), 0);
  const minorShare = minor.reduce((s, p) => s + (p.prSharePct ?? 0), 0);
  const top = parties[0];
  const partyRow = (p: (typeof parties)[number]) => ({
    key: p.partyId,
    cells: [
      name(p.name),
      p.fptpSeats || (p.fptpSeats === 0 ? "0" : dash),
      p.prVotes === null ? dash : formatNumber(p.prVotes),
      p.prSharePct === null ? dash : `${p.prSharePct.toFixed(1)}%`,
    ],
  });
  const partyColumns = [
    { label: "Party" },
    { label: "Direct seats", numeric: true },
    { label: "PR votes", numeric: true },
    { label: "PR share", numeric: true },
  ];

  /* --------------------------------------------------- by province */
  // P-code order (Koshi first), not provinces()'s alphabetical order: the
  // blocks read as a sweep across the country, the way Nepal lists them.
  const provinceBlocks = [...provs]
    .sort((a, b) => (a.ocha_pcode ?? "").localeCompare(b.ocha_pcode ?? ""))
    .map((prov) => {
      const won = cs.filter((c) => c.provinceId === prov.place_id);
      const perParty = new Map<string, { name: string; seats: number }>();
      for (const c of won) {
        const r = perParty.get(c.winner.partyId) ?? { name: c.winner.party, seats: 0 };
        r.seats += 1;
        perParty.set(c.winner.partyId, r);
      }
      return {
        id: prov.place_id,
        name: prov.name_en,
        seats: won.length,
        parties: [...perParty.entries()]
          .map(([id, r]) => ({ id, ...r }))
          .sort((a, b) => b.seats - a.seats),
      };
    })
    .filter((b) => b.seats > 0);
  const leaders = new Set(provinceBlocks.map((b) => b.parties[0]?.id));
  const provinceFinding =
    leaders.size === 1 && provinceBlocks[0]?.parties[0]
      ? `${provinceBlocks[0].parties[0].name} won the most seats in all ${provinceBlocks.length} provinces.`
      : undefined;

  /* -------------------------------------------------- closest races */
  const closest = [...cs].sort((a, b) => a.margin - b.margin).slice(0, 10);
  const narrowest = closest[0];

  return (
    <>
      <Section
        id="parties"
        title="Votes and seats by party"
        sub={`${top.name} took ${top.fptpSeats} of the 165 directly elected seats${top.prSharePct !== null ? ` and ${top.prSharePct.toFixed(1)}% of the proportional vote` : ""}.`}
      >
        <div className="max-w-3xl">
          <KitTable
            caption="Directly elected seats, proportional votes and vote share by party"
            columns={partyColumns}
            rows={major.map(partyRow)}
          />
          {minor.length > 0 && (
            <details className="mt-3">
              <summary className="text-ink-soft hover:text-ink cursor-pointer text-[13px]">
                {minor.length} smaller parties with {formatNumber(minorVotes)}{" "}
                proportional votes ({minorShare.toFixed(1)}%) between them
              </summary>
              <div className="mt-3 max-h-[28rem] overflow-auto">
                <KitTable
                  caption="Parties that won no direct seat and under 1% of the proportional vote"
                  columns={partyColumns}
                  rows={minor.map(partyRow)}
                />
              </div>
            </details>
          )}
          <p className="text-ink-faint mt-3 max-w-prose text-[12.5px]">
            Proportional seats are allocated separately from these votes and are not in
            this dataset, so the table carries the votes themselves. A dash means the
            party did not stand on that ballot.
          </p>
        </div>
      </Section>

      <Section id="provinces" title="Seats by province">
        <ChartFrame
          title="Directly elected seats won in each province"
          getData={getDataFor("hor_fptp_elected_member", "constituency", {
            chartShowsAll: true,
          })}
          finding={provinceFinding}
          accent={accent}
          source="Election Commission Nepal"
          status="Election result"
          about="Each province's directly elected constituencies, grouped by the winning party. One square is one seat."
          table={
            <KitTable
              caption="Seats won by party in each province"
              columns={[
                { label: "Province" },
                { label: "Party" },
                { label: "Seats", numeric: true },
              ]}
              rows={provinceBlocks.flatMap((b) =>
                b.parties.map((p) => ({
                  key: `${b.id}-${p.id}`,
                  cells: [b.name, name(p.name), p.seats],
                })),
              )}
            />
          }
        >
          <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {provinceBlocks.map((b) => (
              <div key={b.id}>
                <h4 className="text-ink m-0 text-[13.5px] font-semibold">
                  {b.name}
                  <span className="text-ink-faint ml-2 font-normal">
                    {b.seats} seats
                  </span>
                </h4>
                <div className="mt-2">
                  <SeatGrid
                    caption={`Seats won by party in ${b.name}`}
                    color={accent}
                    showTop={3}
                    parties={b.parties.map((p) => ({
                      id: p.id,
                      name: p.name,
                      seats: p.seats,
                    }))}
                  />
                </div>
              </div>
            ))}
          </div>
        </ChartFrame>
      </Section>

      <Section
        id="closest"
        title="Closest races"
        sub={
          narrowest
            ? `The narrowest win was ${narrowest.name}, where ${narrowest.winner.party} finished ${formatNumber(narrowest.margin)} votes ahead${narrowest.runnerUp ? ` of ${narrowest.runnerUp.party}` : ""}.`
            : undefined
        }
      >
        <ScrollHint
          outerClassName="max-w-4xl"
          label="Closest races table, scrolls sideways"
        >
          {/* Six columns compress into wrapped fragments at phone widths
              without a floor; with one, the margin columns are reached by
              scrolling, which the edge fade points at. */}
          <KitTable
            minWidth="min-w-[44rem]"
            caption="The ten constituencies decided by the fewest votes"
            columns={[
              { label: "Constituency" },
              { label: "Elected member" },
              { label: "Party" },
              { label: "Runner-up" },
              { label: "Margin (votes)", numeric: true },
              { label: "Margin", numeric: true },
            ]}
            rows={closest.map((c) => ({
              key: c.placeId,
              cells: [
                c.name,
                c.member ? name(c.member) : dash,
                name(c.winner.party),
                c.runnerUp ? name(c.runnerUp.party) : dash,
                formatNumber(c.margin),
                // Okhaldhunga 1 was won by 5 votes; "0.0%" would read as zero.
                c.marginPct < 0.05 ? "<0.1%" : `${c.marginPct.toFixed(1)}%`,
              ],
            }))}
          />
        </ScrollHint>
      </Section>

      <Section
        id="constituencies"
        title="Every constituency"
        sub="All 165 directly elected seats: who won, for which party, and by how much."
      >
        <ConstituencyFinder rows={cs.map((c) => finderRow(c))} accent={accent} />
      </Section>
    </>
  );
}

export function finderRow(c: ConstituencyResult) {
  return {
    id: c.placeId,
    name: c.name,
    nameNe: c.nameNe,
    province: c.province,
    member: c.member,
    party: c.winner.party,
    votes: c.winner.votes,
    margin: c.margin,
    marginPct: c.marginPct,
  };
}

export type FinderRow = ReturnType<typeof finderRow>;
