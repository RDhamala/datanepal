"use client";

import { useState } from "react";
import { numbersFor, say, type Locale } from "@/lib/i18n";
import { useSeen } from "./motion";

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
  locale = "en",
}: {
  parts: Part[];
  caption: string;
  locale?: Locale;
}) {
  const N = numbersFor(locale);
  const [focus, setFocus] = useState<string | null>(null);
  const [ref, seen] = useSeen<HTMLDivElement>();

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
  const cells = parts.flatMap((p, i) => Array.from({ length: counts[i] }, () => p));

  return (
    <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
      <div
        ref={ref}
        className="grid w-[13rem] grid-cols-10 gap-1 sm:w-[14rem]"
        role="img"
        aria-label={caption}
      >
        {cells.map((p, i) => (
          <span
            key={i}
            className="proto-pop aspect-square rounded-[1px] transition-opacity duration-200"
            data-seen={seen}
            style={{
              background: p.color,
              opacity: focus && focus !== p.id ? 0.18 : 1,
              animationDelay: `${(i % 10) * 18 + Math.floor(i / 10) * 40}ms`,
            }}
          />
        ))}
      </div>
      <ul className="m-0 list-none space-y-1 p-0">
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
                  {say(locale, "people", N.int(p.value))}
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
