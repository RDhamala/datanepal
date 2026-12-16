"use client";

import { useSeen } from "./motion";
import { numbersFor, say, type Locale } from "@/lib/i18n";

type Party = { id: string; name: string; seats: number };

/**
 * One square per seat, one row per party. A unit chart rather than bars:
 * seats are whole things, and counting squares is how people already think
 * about a house of 165. Labels sit on the row, so there is no legend to
 * match colours against.
 */
export function SeatGrid({
  parties,
  color,
  caption,
  showTop = 6,
  locale = "en",
}: {
  locale?: Locale;
  parties: Party[];
  color: string;
  caption: string;
  showTop?: number;
}) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const N = numbersFor(locale);
  // Grouping a single party under "others" would hide its name for nothing.
  const cut = parties.length === showTop + 1 ? parties.length : showTop;
  const top = parties.slice(0, cut);
  const rest = parties.slice(cut);
  const restSeats = rest.reduce((s, p) => s + p.seats, 0);
  const rows = restSeats
    ? [
        ...top,
        {
          id: "others",
          name: say(locale, "otherParties", N.int(rest.length)),
          seats: restSeats,
        },
      ]
    : top;
  let n = 0;

  return (
    <div ref={ref}>
      <ul className="m-0 list-none space-y-3 p-0" aria-label={caption}>
        {rows.map((p, r) => {
          const isOther = p.id === "others";
          return (
            <li
              key={p.id}
              className="grid grid-cols-[minmax(0,10rem)_1fr] items-start gap-3"
            >
              <span className="text-[12.5px] leading-tight">
                <span className="text-ink block">{p.name}</span>
                <span className="text-ink-faint tabular">
                  {say(locale, "seats", N.int(p.seats), p.seats)}
                </span>
              </span>
              <span className="flex flex-wrap gap-[3px] pt-0.5" aria-hidden="true">
                {Array.from({ length: p.seats }, (_, i) => {
                  const delay = `${Math.min(n++, 160) * 6 + r * 30}ms`;
                  return (
                    <span
                      key={i}
                      className="proto-pop inline-block h-[9px] w-[9px] rounded-[1px]"
                      data-seen={seen}
                      style={{
                        background: isOther ? "var(--color-line-strong)" : color,
                        animationDelay: delay,
                      }}
                    />
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
