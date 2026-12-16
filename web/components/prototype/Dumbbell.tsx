"use client";

import { useEffect, useRef, useState } from "react";
import { Tooltip, useSeen } from "./motion";
import { Key, Row } from "./Pyramid";
import { numbersFor, say, t as tr, type Locale } from "@/lib/i18n";
import { langOf } from "@/lib/lang";
import { marked } from "@/components/kit/Marked";

type Item = { name: string; women: number; men: number };

const WOMEN = "var(--color-series-1)";
const MEN = "var(--color-series-2)";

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
  unit = "%",
  order = "gap",
  focus,
  rowLabel,
  locale = "en",
}: {
  items: Item[];
  caption: string;
  unit?: string;
  order?: "gap" | "given";
  focus?: string;
  /** Header of the rows in the data table. Provinces by default. */
  rowLabel?: string;
  locale?: Locale;
}) {
  const N = numbersFor(locale);
  const f1 = (v: number) => N.fixed(v, 1);
  const LW = tr(locale, "label.women");
  const LM = tr(locale, "label.men");
  const [active, setActive] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; w: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [ref, seen] = useSeen<SVGSVGElement>();

  const rows =
    order === "given"
      ? items
      : [...items].sort((a, b) => b.men - b.women - (a.men - a.women));
  const all = rows.flatMap((r) => [r.women, r.men]);
  const lo = Math.floor(Math.min(...all) / 10) * 10;
  const hi = Math.ceil(Math.max(...all) / 10) * 10;

  // The viewBox follows the box's own width (down to 320), so text keeps its
  // stated size on a phone instead of scaling down to 7px with the drawing.
  // 560 on the server and the first client render, so hydration matches.
  const [W, setW] = useState(560);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (w) setW(Math.round(Math.max(320, Math.min(560, w))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const LABEL = 108;
  const RIGHT = 52;
  const ROW = 34;
  const TOP = 8;
  const H = TOP + rows.length * ROW + 22;
  const x = (v: number) => LABEL + ((v - lo) / (hi - lo)) * (W - LABEL - RIGHT);
  const ticks = Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + i * 10);

  const point = (e: React.PointerEvent, i: number) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    setActive(i);
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, w: box.width });
  };
  const a = active !== null ? rows[active] : null;

  return (
    <div ref={boxRef} className="relative">
      <div className="mb-3 flex gap-4 text-[12px]">
        <Key color={WOMEN} label={LW} />
        <Key color={MEN} label={LM} />
      </div>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={caption}
        onPointerLeave={() => {
          setActive(null);
          setTip(null);
        }}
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
              {locale === "ne" ? N.int(t) : t}
              {unit}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = TOP + i * ROW + ROW / 2;
          const dim = active !== null && active !== i;
          const gap = r.men - r.women;
          const delay = `${i * 70}ms`;
          return (
            <g
              key={r.name}
              onPointerMove={(e) => point(e, i)}
              opacity={dim ? 0.35 : 1}
              className="transition-opacity"
            >
              <rect x={0} y={y - ROW / 2} width={W} height={ROW} fill="transparent" />
              <text
                x={0}
                y={y + 4}
                lang={langOf(r.name, locale)}
                className={`fill-ink text-[12.5px] ${r.name === focus ? "font-semibold" : ""}`}
              >
                {r.name}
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
                {gap > 0 ? "+" : ""}
                {f1(gap)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-ink-faint mt-1 text-right text-[11px]">
        {tr(locale, "chart.gapNote")}
      </p>

      {a && tip && (
        <Tooltip x={tip.x} y={tip.y} width={tip.w}>
          <div className="text-ink font-semibold">{a.name}</div>
          <Row color={WOMEN} label={LW} value={`${f1(a.women)}${unit}`} />
          <Row color={MEN} label={LM} value={`${f1(a.men)}${unit}`} />
          <div className="text-ink-faint border-line mt-1.5 border-t pt-1.5">
            {say(locale, "gapPoints", f1(Math.abs(a.men - a.women)))}
          </div>
        </Tooltip>
      )}

      <div className="sr-only">
        <table>
          <caption>{marked(caption, locale)}</caption>
          <thead>
            <tr>
              <th scope="col">{rowLabel ?? tr(locale, "type.province")}</th>
              <th scope="col">{LW}</th>
              <th scope="col">{LM}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row" lang={langOf(r.name, locale)}>
                  {r.name}
                </th>
                <td>
                  {f1(r.women)}
                  {unit}
                </td>
                <td>
                  {f1(r.men)}
                  {unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
