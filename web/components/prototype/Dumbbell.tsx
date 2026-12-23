"use client";

import { useEffect, useRef, useState } from "react";
import { Readout, useSeen } from "./motion";
import { niceAxis } from "@/lib/chart-scale";
import { langOf } from "@/lib/lang";
import { phrase } from "@/lib/phrases";
import { numbers } from "@/lib/numbers";

function Key({ color, label }: { color: string; label: string }) {
  return (
    <span className="text-ink-soft inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="inline-block h-2.5 w-2.5 rounded-sm"
        style={{ background: color }}
      />
      {label}
    </span>
  );
}

type Item = { id?: string; name: string; women: number; men: number };

/**
 * Break a row name into at most two lines that fit the label gutter.
 *
 * Greedy, by words, against a character budget: crude next to real text
 * measurement, but the SVG is laid out before the browser can measure, and
 * at 12.5px the estimate is within a glyph or two. A single word longer
 * than the budget stays whole — a name is never broken mid-word.
 */
function splitName(name: string, budget: number): string[] {
  if (name.length <= budget) return [name];
  const words = name.split(" ");
  if (words.length === 1) return [name];
  let first = "";
  let i = 0;
  while (i < words.length - 1) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (next.length > budget && first) break;
    first = next;
    i += 1;
  }
  return [first, words.slice(i).join(" ")];
}

const WOMEN = "var(--color-women)";
const MEN = "var(--color-men)";

/**
 * Two rates per row, joined by a line: the length of the line is the gap.
 *
 * Rows are sorted by the gap, widest first, because the gap is the point,
 * unless `order="given"`: a place read against its own lineage keeps the
 * lineage's order, and `focus` sets that place's name in bold. The
 * axis is trimmed to the data's range: these are dots on a scale, not bars,
 * so nothing is being measured from zero.
 */
export function Dumbbell({
  items,
  caption,
  finding,
  unit = "%",
  order = "gap",
  focus,
  names = ["Women", "Men"],
}: {
  items: Item[];
  caption: string;
  /** The finding sentence, appended to the accessible name. */
  finding?: string;
  unit?: string;
  order?: "gap" | "given";
  focus?: string;
  /** What the two sexes are called: girls and boys, where all are children. */
  names?: [string, string];
  /** Header of the rows in the data table. Provinces by default. */
}) {
  const N = numbers;
  const f1 = (v: number) => N.fixed(v, 1);
  const [LW, LM] = names;
  const [active, setActive] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [ref, seen] = useSeen<SVGSVGElement>();

  const rows =
    order === "given"
      ? items
      : [...items].sort((a, b) => b.men - b.women - (a.men - a.women));
  const all = rows.flatMap((r) => [r.women, r.men]);
  // A group held by a fraction of one percent needs a scale of its own.
  const { lo, hi, ticks } = niceAxis(Math.min(...all), Math.max(...all), 6);

  // The viewBox follows the box's own width (down to 320), so text keeps its
  // stated size on a phone instead of scaling down to 7px with the drawing.
  // 560 on the server and the first client render, so hydration matches.
  const [W, setW] = useState(560);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (w) setW(Math.round(Math.max(320, Math.min(760, w))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const LABEL = 108;
  const RIGHT = 52;
  const ROW = 34;
  const TOP = 8;
  const H = TOP + rows.length * ROW + 22;
  /* To a tenth of a unit: finer than the chart can draw, and a fifth the
     length of the float written out in full. */
  const x = (v: number) =>
    Math.round((LABEL + ((v - lo) / (hi - lo || 1)) * (W - LABEL - RIGHT)) * 10) / 10;

  const point = (_e: React.PointerEvent, i: number) => setActive(i);
  const a = active !== null ? rows[active] : null;

  return (
    <div ref={boxRef} className="relative max-w-[760px]">
      <div className="mb-3 flex gap-4 text-[12px]">
        <Key color={WOMEN} label={LW} />
        <Key color={MEN} label={LM} />
      </div>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full max-w-[760px]"
        role="img"
        aria-label={finding ? `${caption.replace(/[.\s]+$/, "")}. ${finding}` : caption}
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={x(t)}
              x2={x(t)}
              y1={TOP - 4}
              y2={H - 18}
              className="stroke-line"
              strokeDasharray="2 4"
            />
            <text
              x={x(t)}
              y={H - 4}
              textAnchor="middle"
              className="fill-ink-faint tabular text-[10.5px]"
            >
              {t}
              {unit}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = TOP + i * ROW + ROW / 2;
          const dim = active !== null && active !== i;
          const gap = r.men - r.women;
          const delay = `${i * 70}ms`;
          // ~16 characters is what the 108px gutter holds at 12.5px. Longer
          // names used to run under the leftmost dots on narrow screens.
          const lines = splitName(r.name, 16);
          return (
            <g
              key={r.id ?? r.name}
              onPointerMove={(e) => point(e, i)}
              opacity={dim ? 0.35 : 1}
              className="transition-opacity"
            >
              <rect x={0} y={y - ROW / 2} width={W} height={ROW} fill="transparent" />
              <text
                x={0}
                y={lines.length > 1 ? y - 2 : y + 4}
                lang={langOf(r.name)}
                className={`fill-ink text-[12.5px] ${r.name === focus ? "font-semibold" : ""}`}
              >
                {lines.map((line, li) => (
                  <tspan key={li} x={0} dy={li === 0 ? 0 : 13}>
                    {line}
                  </tspan>
                ))}
              </text>
              <line
                x1={x(Math.min(r.women, r.men))}
                x2={x(Math.max(r.women, r.men))}
                y1={y}
                y2={y}
                className="stroke-line-strong proto-bar-r"
                strokeWidth={4}
                strokeLinecap="round"
                data-seen={seen}
                style={{ animationDelay: delay }}
              />
              <circle
                cx={x(r.women)}
                cy={y}
                r={6.5}
                fill={WOMEN}
                className="stroke-surface proto-pop"
                strokeWidth={2}
                data-seen={seen}
                style={{ animationDelay: delay }}
              />
              <circle
                cx={x(r.men)}
                cy={y}
                r={6.5}
                fill={MEN}
                className="stroke-surface proto-pop"
                strokeWidth={2}
                data-seen={seen}
                style={{ animationDelay: delay }}
              />
              <text
                x={W}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-soft tabular text-[11.5px] font-medium"
              >
                {Math.abs(gap) < 0.05 ? "" : gap > 0 ? "+" : ""}
                {f1(Math.abs(gap) < 0.05 ? 0 : gap)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-ink-faint mt-1 text-right text-[11px]">
        {`Gap in percentage points, ${LM.toLowerCase()} minus ${LW.toLowerCase()}`}
      </p>

      <Readout>
        {a && (
          <>
            <span className="text-ink font-semibold" lang={langOf(a.name)}>
              {a.name}
            </span>
            {" — "}
            {LW} <span className="tabular text-ink">{`${f1(a.women)}${unit}`}</span>
            {" · "}
            {LM} <span className="tabular text-ink">{`${f1(a.men)}${unit}`}</span>
            <span className="text-ink-faint">
              {" · "}
              {phrase.gapPoints(f1(Math.abs(a.men - a.women)))}
            </span>
          </>
        )}
      </Readout>

      {/* No hidden table of its own: every use sits in a ChartFrame whose
          Table tab carries the same rows, and a second copy only doubled the
          page's weight for a screen reader to meet the same numbers twice. */}
    </div>
  );
}
