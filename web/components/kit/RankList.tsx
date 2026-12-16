import Link from "next/link";
import type { Unit } from "@/lib/types";
import { formatWithUnit } from "@/lib/format";
import { scriptAttrs } from "@/lib/lang";

export type RankRow = { id: string; name: string; href?: string; value: number };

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
 */
export function RankList({
  rows,
  focusId,
  unit,
  accent,
  label,
  limit = 8,
}: {
  rows: RankRow[];
  focusId?: string;
  unit?: Unit;
  accent: string;
  label: string;
  limit?: number;
}) {
  const ranked = [...rows].sort((a, b) => b.value - a.value);
  const max = ranked[0]?.value || 1;
  const focusIdx = ranked.findIndex((r) => r.id === focusId);
  // Always show the page's own place, even when it ranks below the cut.
  const head = ranked.slice(0, limit);
  const showFocusSeparately = focusIdx >= limit;
  const rest = ranked.slice(limit).filter((r) => r.id !== focusId);

  const row = (r: RankRow, i: number) => {
    const on = r.id === focusId;
    return (
      <li key={r.id}>
        <Row
          href={r.href}
          aria-current={on ? "page" : undefined}
          className={`${r.href ? "hover:bg-surface-sunken" : ""} -mx-2 grid grid-cols-[1.75rem_minmax(0,1fr)_5.5rem] items-center gap-x-3 px-2 py-1.5 text-[13px] no-underline`}
        >
          <span className="text-ink-faint tabular text-right">{i + 1}</span>
          <span className="min-w-0">
            <span
              {...scriptAttrs(
                r.name,
                `block truncate ${on ? "text-ink font-semibold" : "text-ink"}`,
              )}
            >
              {r.name}
            </span>
            <span className="bg-surface-sunken mt-1 block h-1.5">
              <span
                className="block h-full"
                style={{
                  width: `${Math.max((r.value / max) * 100, 1)}%`,
                  background: on ? accent : "var(--color-ink-faint)",
                  opacity: on ? 1 : 0.45,
                }}
              />
            </span>
          </span>
          <span
            className={`tabular text-right ${on ? "text-ink font-semibold" : "text-ink-soft"}`}
          >
            {formatWithUnit(r.value, unit)}
          </span>
        </Row>
      </li>
    );
  };

  return (
    <div>
      <ol className="m-0 list-none p-0" aria-label={label}>
        {head.map((r, i) => row(r, i))}
        {showFocusSeparately && (
          <>
            <li aria-hidden className="text-ink-faint py-0.5 pl-10 text-[12px]">
              ⋮
            </li>
            {row(ranked[focusIdx], focusIdx)}
          </>
        )}
      </ol>
      {rest.length > 0 && (
        <details className="group mt-2">
          <summary className="text-ink-faint hover:text-ink cursor-pointer list-none text-[13px]">
            <span className="border-line-strong border-b">{rest.length} more</span>
          </summary>
          <ol className="m-0 mt-2 list-none p-0" aria-label={`${label}, continued`}>
            {rest.map((r) => row(r, ranked.indexOf(r)))}
          </ol>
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
