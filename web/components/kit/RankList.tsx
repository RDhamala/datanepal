"use client";

import { competitionRanks } from "@/lib/ranks";
import { useState } from "react";
import Link from "@/components/kit/Link";
import type { Unit } from "@/lib/types";
import { formatWithUnit } from "@/lib/format";
import { scriptAttrs } from "@/lib/lang";

export type RankRow = {
  id: string;
  name: string;
  href?: string;
  value: number;
  /** Shown in place of the formatted value, where no Unit says it well
      ("Rs 19,345" rather than the compact "Rs 19.3K"). */
  text?: string;
};

/**
 * Places ranked, with in-row bars and the page's own place picked out.
 *
 * Used for "local governments in this district" and "nearby places". It is
 * the main way a reader reaches a sibling page, which is what links the long
 * tail of 753 local governments to each other. Rows past `limit` sit behind a
 * disclosure rather than being dropped, so every sibling is still a link.
 *
 * Plain list markup, not a drawing: names and values are real text. Rows
 * without an href (parties) render as text rather than links.
 *
 * A client component although it holds no state, and its row styling lives
 * in four classes in globals.css (.rl-*). The budget section on every place
 * page ranks its siblings with this; rendered on the server it was written
 * twice -- as HTML and again as the tree React hydrates from -- with the same
 * six utility strings on every row, about 24 KB on a district of 16. As a
 * client component the second copy is only the rows' data.
 */
export function RankList({
  rows,
  focusId,
  unit,
  accent,
  label,
  limit = 8,
  restOnOpen = false,
}: {
  rows: RankRow[];
  focusId?: string;
  unit?: Unit;
  accent: string;
  label: string;
  limit?: number;
  /**
   * Mount the rows past `limit` only when the reader opens them. Only for a
   * list whose places are linked elsewhere on the same page -- the budget
   * section's sibling ranking, whose every sibling the place explorer above
   * already links -- because otherwise these rows are how a sibling page
   * gets its link, and a crawler never opens the disclosure.
   */
  restOnOpen?: boolean;
}) {
  const [restShown, setRestShown] = useState(!restOnOpen);
  const ranked = [...rows].sort((a, b) => b.value - a.value);
  const max = ranked[0]?.value || 1;
  const ranks = competitionRanks(rows);
  const focusIdx = ranked.findIndex((r) => r.id === focusId);
  // Always show the page's own place, even when it ranks below the cut.
  const head = ranked.slice(0, limit);
  const showFocusSeparately = focusIdx >= limit;
  const rest = ranked.slice(limit).filter((r) => r.id !== focusId);

  const row = (r: RankRow) => {
    const on = r.id === focusId;
    return (
      <li key={r.id}>
        <Row
          href={r.href}
          aria-current={on ? "page" : undefined}
          className={r.href ? "rl-row rl-link" : "rl-row"}
        >
          <span className="rl-n">{ranks.get(r.id)}</span>
          <span className="min-w-0">
            <span
              {...scriptAttrs(
                r.name,
                `block truncate ${on ? "text-ink font-semibold" : "text-ink"}`,
              )}
            >
              {r.name}
            </span>
            <span className="rl-track">
              <span
                className={on ? "rl-bar" : "rl-bar rl-bar-off"}
                style={{
                  width: `${Math.max((r.value / max) * 100, 1).toFixed(1)}%`,
                  ...(on && { background: accent, opacity: 1 }),
                }}
              />
            </span>
          </span>
          <span
            className={`tabular text-right ${on ? "text-ink font-semibold" : "text-ink-soft"}`}
          >
            {r.text ?? formatWithUnit(r.value, unit)}
          </span>
        </Row>
      </li>
    );
  };

  return (
    <div>
      <ol className="m-0 list-none p-0" aria-label={label}>
        {head.map(row)}
        {showFocusSeparately && (
          <>
            {/* Only when rows are skipped: the 9th of 9 follows the 8th directly. */}
            {focusIdx > limit && (
              <li aria-hidden className="text-ink-faint py-0.5 pl-10 text-[12px]">
                ⋮
              </li>
            )}
            {row(ranked[focusIdx])}
          </>
        )}
      </ol>
      {rest.length > 0 && (
        <details
          className="group mt-2"
          onToggle={(e) => e.currentTarget.open && setRestShown(true)}
        >
          <summary className="text-ink-faint hover:text-ink cursor-pointer list-none text-[13px]">
            <span className="border-line-strong border-b">{rest.length} more</span>
          </summary>
          {restShown && (
            <ol className="m-0 mt-2 list-none p-0" aria-label={`${label}, continued`}>
              {rest.map(row)}
            </ol>
          )}
        </details>
      )}
    </div>
  );
}

/** A link when the row has a page, plain text when it does not (a party). */
function Row({
  href,
  children,
  ...rest
}: {
  href?: string;
  className: string;
  "aria-current"?: "page";
  children: React.ReactNode;
}) {
  return href ? (
    <Link href={href} {...rest}>
      {children}
    </Link>
  ) : (
    <div className={rest.className}>{children}</div>
  );
}
