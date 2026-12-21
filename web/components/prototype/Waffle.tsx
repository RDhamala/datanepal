"use client";

import { useState } from "react";
import { useSeen } from "./motion";
import { phrase } from "@/lib/phrases";
import { numbers } from "@/lib/numbers";

type Part = { id: string; label: string; value: number; color: string };

/**
 * One hundred squares, one per percent. Easier to read than a pie for "how
 * many out of a hundred", and every square is the same size, so nothing is
 * judged by angle. Pointing at a category in the key lights up its squares.
 *
 * Squares are allocated by largest remainder so they always total exactly 100.
 * That can give a very small category one square (0.4% shows as 1 of 100), so
 * the key always prints the exact share beside it.
 */
export function Waffle({
  parts,
  caption,
  finding,
}: {
  parts: Part[];
  caption: string;
  /** The finding sentence, appended to the accessible name. */
  finding?: string;
}) {
  const N = numbers;
  const [focus, setFocus] = useState<string | null>(null);
  const [ref, seen] = useSeen<SVGSVGElement>();

  const total = parts.reduce((s, p) => s + p.value, 0);
  const exact = parts.map((p) => (p.value / total) * 100);
  const counts = exact.map(Math.floor);
  let left = 100 - counts.reduce((s, c) => s + c, 0);
  exact
    .map((e, i) => ({ i, r: e - Math.floor(e) }))
    .sort((a, b) => b.r - a.r)
    .forEach(({ i }) => {
      if (left > 0) {
        counts[i]++;
        left--;
      }
    });
  /*
    One path per category, each square a subpath, in a 10 x 10 viewBox.

    The grid used to be 100 spans, each carrying its own class list and
    inline style, which made this the heaviest chart on every place page:
    25 KB of a local page's HTML for one hundred coloured squares. A path per
    category draws the same squares in about 2 KB, and focusing a category in
    the key still dims the others, now one element at a time instead of a
    hundred.
  */
  const S = 0.86; // square size; the rest of each unit is the gap
  let next = 0;
  const shapes = parts.map((p, i) => {
    let d = "";
    for (let k = 0; k < counts[i]; k++, next++) {
      d += `M${next % 10} ${Math.floor(next / 10)}h${S}v${S}h-${S}z`;
    }
    return { p, d };
  });

  return (
    /*
      Side by side only where both fit. This used to switch at the viewport's
      sm breakpoint, but the waffle sits in one column of a two-column profile
      grid from 768px, and there the column is 328px against the 385px the
      pair needs: the key ran 58px out of its column and off a 768px screen,
      cutting off the percentages. Wrapping asks the column, not the window.
    */
    <div className="flex flex-wrap items-center gap-6">
      <svg
        ref={ref}
        viewBox={`0 0 ${9 + S} ${9 + S}`}
        className="block w-[13rem] shrink-0 sm:w-[14rem]"
        role="img"
        aria-label={finding ? `${caption.replace(/[.\s]+$/, "")}. ${finding}` : caption}
      >
        {shapes.map(({ p, d }, i) =>
          d ? (
            <path
              key={p.id}
              d={d}
              className="proto-pop transition-opacity duration-200"
              data-seen={seen}
              style={{
                fill: p.color,
                opacity: focus && focus !== p.id ? 0.18 : 1,
                animationDelay: `${i * 90}ms`,
              }}
            />
          ) : null,
        )}
      </svg>
      <ul className="m-0 min-w-0 flex-[1_1_9rem] list-none space-y-1 p-0">
        {parts.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onPointerEnter={() => setFocus(p.id)}
              onPointerLeave={() => setFocus(null)}
              onFocus={() => setFocus(p.id)}
              onBlur={() => setFocus(null)}
              className={`hover:bg-surface-sunken flex w-full items-baseline gap-2.5 px-2 py-1.5 text-left transition-colors ${
                focus === p.id ? "bg-surface-sunken" : ""
              }`}
            >
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 shrink-0 translate-y-0.5 rounded-[1px]"
                style={{ background: p.color }}
              />
              <span className="min-w-0 flex-1">
                <span className="text-ink block text-[13px]">{p.label}</span>
                <span className="text-ink-faint tabular block text-[11px]">
                  {phrase.people(N.int(p.value))}
                </span>
              </span>
              <span className="text-ink tabular text-[15px] font-semibold">
                {exact[i] < 1 ? N.fixed(exact[i], 1) : N.int(Math.round(exact[i]))}%
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
