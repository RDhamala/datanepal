"use client";

import { useId, useState } from "react";
import type { Unit } from "@/lib/types";
import { RankList, type RankRow } from "@/components/kit/RankList";

export type RankMeasure = {
  key: string;
  /** The tab's own label, a word or two. */
  tab: string;
  title: string;
  note: string;
  /** The list's accessible name. */
  label: string;
  unit?: Unit;
  /** One per place, in the order of `places`; null where it has none. */
  values: (number | null)[];
  /** "rupees": whole rupees in full, "Rs 19,345", where the currency Unit
      would print the compact "Rs 19.3K". Formatted here rather than sent
      as text beside every value. */
  format?: "rupees";
};

/**
 * One ranked list of the same places, by one of several measures.
 *
 * The budget section ranks a place's siblings twice -- by spending per person
 * and by share of allocation released. As two RankLists that wrote every
 * sibling's name, link and row markup twice, about 7 KB on a district of 20,
 * on pages already at their 200 KB budget. Here the places are written once
 * and each measure adds only its numbers; the hidden measure renders nothing
 * until its tab is chosen.
 */
export function RankSwitch({
  places,
  measures,
  focusId,
  accent,
  restOnOpen,
}: {
  places: Omit<RankRow, "value" | "text">[];
  measures: RankMeasure[];
  focusId?: string;
  accent: string;
  restOnOpen?: boolean;
}) {
  const id = useId();
  const [active, setActive] = useState(measures[0].key);
  const m = measures.find((x) => x.key === active) ?? measures[0];
  const rows: RankRow[] = places.flatMap((p, i) => {
    const value = m.values[i];
    if (value == null) return [];
    const text =
      m.format === "rupees" ? `Rs ${value.toLocaleString("en-US")}` : undefined;
    return [{ ...p, value, text }];
  });

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h3 className="text-ink text-[15px] font-semibold">{m.title}</h3>
        {measures.length > 1 && (
          <div
            role="tablist"
            aria-label="Rank by"
            className="flex shrink-0 gap-4 text-[13px]"
          >
            {measures.map((x, i) => {
              const on = x.key === m.key;
              return (
                <button
                  key={x.key}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${x.key}`}
                  aria-selected={on}
                  aria-controls={`${id}-panel`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setActive(x.key)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                    e.preventDefault();
                    const step = e.key === "ArrowRight" ? 1 : -1;
                    const next =
                      measures[(i + step + measures.length) % measures.length];
                    setActive(next.key);
                    document.getElementById(`${id}-tab-${next.key}`)?.focus();
                  }}
                  className={on ? "cf-tab cf-tab-on" : "cf-tab"}
                >
                  {x.tab}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div
        role={measures.length > 1 ? "tabpanel" : undefined}
        id={`${id}-panel`}
        aria-labelledby={measures.length > 1 ? `${id}-tab-${m.key}` : undefined}
      >
        <p className="text-ink-faint mb-4 text-[12px]">{m.note}</p>
        <RankList
          key={m.key}
          rows={rows}
          focusId={focusId}
          unit={m.unit}
          accent={accent}
          restOnOpen={restOnOpen}
          label={m.label}
        />
      </div>
    </div>
  );
}
