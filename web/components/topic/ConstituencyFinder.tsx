"use client";

import { OutLink } from "@/components/kit/OutLink";
import { useId, useMemo, useState } from "react";
import { formatNumber } from "@/lib/format";
import { scriptAttrs } from "@/lib/lang";
import { KitTable } from "@/components/kit/ChartFrame";
import type { FinderRow } from "./ElectionDashboard";

/**
 * A filterable table of all 165 constituencies. The filter is plain text
 * matching over everything a reader might know -- the constituency ("Gulmi
 * 2"), the province, the winning party in either script, or the elected
 * member's name -- because there are no constituency pages yet to browse to.
 * The full table is in the HTML; filtering only hides rows, so the figures
 * are there without JavaScript and for crawlers.
 */
export function ConstituencyFinder({ rows }: { rows: FinderRow[] }) {
  const [q, setQ] = useState("");
  const id = useId().replace(/:/g, "");

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) =>
      [r.name, r.nameNe, r.province, r.party, r.member]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(needle)),
    );
  }, [rows, q]);

  return (
    <div className="max-w-4xl">
      <p className="text-ink-soft mb-4 text-[14px]">
        Each independent counts as a separate candidate. Results:{" "}
        <OutLink href="https://result.election.gov.np/">Election Commission</OutLink>.
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label htmlFor={`${id}-q`} className="text-ink-soft text-[13px]">
          Filter by constituency, province, party or member
        </label>
        <input
          id={`${id}-q`}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full max-w-xs border px-3 text-[14px]"
        />
        <p aria-live="polite" className="text-ink-faint m-0 text-[12.5px]">
          {shown.length === rows.length
            ? `All ${rows.length} constituencies`
            : `${shown.length} of ${rows.length} constituencies`}
        </p>
      </div>
      <div
        className="scroll-table mt-4 max-h-[32rem] overflow-auto"
        tabIndex={0}
        role="region"
        aria-label="Constituency results"
      >
        <KitTable
          caption="Every constituency's winner, party, votes and margin"
          columns={[
            { label: "Constituency" },
            { label: "Province" },
            { label: "Elected member" },
            { label: "Party" },
            { label: "Votes", numeric: true },
            { label: "Margin", numeric: true },
          ]}
          rows={shown.map((r) => ({
            key: r.id,
            cells: [
              r.name,
              r.province,
              r.member ? <span {...scriptAttrs(r.member)}>{r.member}</span> : "—",
              <span key="p" {...scriptAttrs(r.party)}>
                {r.party}
              </span>,
              formatNumber(r.votes),
              formatNumber(r.margin),
            ],
          }))}
        />
      </div>
    </div>
  );
}
