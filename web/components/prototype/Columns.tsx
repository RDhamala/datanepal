"use client";

import { TrendValue } from "./TrendValue";

import { yearLabels } from "@/lib/chart-scale";

import { useRef, useState } from "react";
import type { Unit } from "@/lib/types";
import { formatWithUnit } from "@/lib/format";
import { Readout, useSeen, useViewWidth } from "./motion";

type Point = { year: number; value: number };

/**
 * One column per year, above or below zero. For a volatile rate like
 * inflation, columns show each year as its own event, where a line implies a
 * smooth path between them. Columns below zero (deflation) are drawn in a
 * neutral tone, because below zero is a different thing, not a worse one.
 *
 * Keyboard: one tab stop with slider semantics, like the line charts.
 */
export function Columns({
  points,
  unit,
  label,
  color,
  headline = false,
  height = 170,
}: {
  points: Point[];
  unit?: Unit;
  label: string;
  color: string;
  headline?: boolean;
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = useViewWidth(svgRef);
  const [wrapRef, seen] = useSeen<HTMLDivElement>();

  const PAD = { top: 12, right: 8, bottom: 24, left: 36 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const vals = points.map((p) => p.value);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const step = plotW / points.length;
  const bw = Math.max(step * 0.72, 1);
  const x = (i: number) => PAD.left + i * step + (step - bw) / 2;
  const last = points.length - 1;
  const yearIndices = yearLabels(points[0].year, points[last].year, plotW)
    .map((year) => points.findIndex((p) => p.year === year))
    .filter((i) => i >= 0);

  const select = (i: number) => setActive(i);
  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const vx = ((e.clientX - box.left) / box.width) * W;
    select(Math.min(Math.max(Math.floor((vx - PAD.left) / step), 0), last));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const cur = active ?? last;
    const map: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowUp: 1,
    };
    let next: number | null = null;
    if (e.key in map) next = cur + map[e.key];
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    if (next === null) return;
    e.preventDefault();
    select(Math.min(Math.max(next, 0), last));
  };
  const clear = () => setActive(null);

  const p = points[active ?? last];
  const ticks = [lo, 0, hi].filter((t, i, a) => a.indexOf(t) === i);

  return (
    <div ref={wrapRef} className="relative">
      {headline && (
        <TrendValue point={p} previous={points[(active ?? last) - 1]} unit={unit} />
      )}
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label}, ${points[0].year} to ${points[last].year}. Year`}
        aria-valuemin={points[0].year}
        aria-valuemax={points[last].year}
        aria-valuenow={p.year}
        aria-valuetext={`${p.year}: ${formatWithUnit(p.value, unit)}`}
        onKeyDown={onKey}
        onFocus={() => select(active ?? last)}
        onBlur={clear}
        className="rounded-md"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${height}`}
          className="block h-auto w-full"
          style={{ touchAction: "pan-y" }}
          aria-hidden="true"
          focusable="false"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={(e) => {
            // A touch pointer leaves as soon as the reader lifts a finger.
            if (e.pointerType !== "touch") clear();
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className={t === 0 ? "stroke-line-strong" : "stroke-line"}
                strokeDasharray={t === 0 ? undefined : "2 4"}
              />
              <text
                x={PAD.left - 6}
                y={y(t) + 3.5}
                textAnchor="end"
                className="fill-ink-faint tabular text-[11px]"
              >
                {Math.round(t)}%
              </text>
            </g>
          ))}
          {points.map((pt, i) => {
            const neg = pt.value < 0;
            const top = y(Math.max(pt.value, 0));
            const h = Math.max(Math.abs(y(pt.value) - y(0)), 1);
            return (
              <rect
                key={pt.year}
                x={x(i)}
                y={top}
                width={bw}
                height={h}
                rx={1}
                fill={neg ? "var(--color-ink-faint)" : color}
                stroke={active === i ? "var(--color-ink)" : undefined}
                strokeWidth={1.5}
                className={neg ? "proto-col-down" : "proto-col-up"}
                data-seen={!headline && seen}
                style={{ animationDelay: `${i * 12}ms` }}
              />
            );
          })}
          {yearIndices.map((i) => (
            <text
              key={i}
              x={x(i) + bw / 2}
              y={height - 6}
              textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
              className="fill-ink-faint tabular text-[11px]"
            >
              {points[i].year}
            </text>
          ))}
        </svg>
      </div>
      {!headline && (
        <Readout>
          <span className={active !== null ? "text-ink font-semibold" : undefined}>
            {p.year}
          </span>
          {" — "}
          <span className="tabular text-ink">{formatWithUnit(p.value, unit)}</span>
          <span className="text-ink-faint">
            {" · "}
            {p.value < 0
              ? "prices fell"
              : p.value > 0
                ? "prices rose"
                : "prices were unchanged"}
          </span>
        </Readout>
      )}
    </div>
  );
}
