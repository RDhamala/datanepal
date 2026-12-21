"use client";

import { useRef, useState } from "react";
import { niceTicks } from "@/lib/chart-scale";
import { formatChange, formatCompact, formatWithUnit } from "@/lib/format";
import type { Unit } from "@/lib/types";
import { STROKE, TYPE } from "@/lib/viz";

/*
  The drawing half of TrendChart, made readable at any year.

  TrendChart stays a server component and keeps the data table; this is the
  only part that needs the browser. Before it, a reader who wanted GDP per
  capita in 2008 had to open a sixty-row table and scan for it, which is the
  job the line was supposed to save them.

  Three ways in, one state:

  - Pointer: moving across the plot snaps a guide to the nearest year. Pointer
    events rather than mouse events, with `touch-action: pan-y`, so a finger
    dragging sideways scrubs and a finger dragging down still scrolls the page.
  - Keyboard: the plot is one tab stop with slider semantics. Arrows step a
    year, Page Up/Down step ten, Home/End jump to the ends. Focusing it selects
    the latest year, which is the value a reader most often wants.
  - Screen reader: `aria-valuetext` carries year, value and status on every
    step, so the number is announced where the reader already is.

  The readout is a fixed line under the plot, not a tooltip -- the same
  decision Figure and MetricMap made, for the same reason: a tooltip covers the
  line it is describing. It is deliberately *not* aria-live. The slider's
  valuetext already announces each step; a live region as well would read every
  value twice.
*/

type Point = { year: number; value: number; status?: string };

export function TrendPlot({
  points,
  unit,
  label,
  height = 160,
}: {
  points: Point[];
  unit?: Unit;
  label: string;
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const W = 720;
  const PAD = { top: 12, right: 16, bottom: 24, left: 48 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;

  const years = points.map((p) => p.year);
  const values = points.map((p) => p.value);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);

  // Include zero for counts and currency, where a truncated axis exaggerates
  // change. Rates that go negative keep their own range, because forcing zero
  // on an inflation series hides the thing the reader came for.
  const includeZero = unit?.unit_kind !== "ratio" && rawMin >= 0;
  const { lo, hi, ticks } = niceTicks(
    includeZero ? 0 : rawMin - (rawMax - rawMin) * 0.1,
    rawMax + (rawMax - rawMin) * 0.1 || rawMax * 1.1 || 1,
  );

  const x = (yr: number) =>
    PAD.left + ((yr - minYear) / Math.max(maxYear - minYear, 1)) * plotW;
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH;

  const path = points
    .map((p, i) => `${i ? "L" : "M"}${x(p.year)},${y(p.value)}`)
    .join(" ");
  const lastIdx = points.length - 1;
  const last = points[lastIdx];

  const xTicks = [minYear, Math.round((minYear + maxYear) / 2), maxYear];
  const zeroCrossing = lo < 0 && hi > 0;

  /** Nearest observation to a viewBox x, by year -- series can have gaps. */
  const nearest = (vx: number) => {
    const yr = minYear + ((vx - PAD.left) / plotW) * (maxYear - minYear);
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].year - yr) < Math.abs(points[best].year - yr)) best = i;
    }
    return best;
  };

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    setActive(nearest(((e.clientX - box.left) / box.width) * W));
  };

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const cur = active ?? lastIdx;
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -10,
      PageUp: 10,
    };
    let next: number | null = null;
    if (e.key in step) next = cur + step[e.key];
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = lastIdx;
    if (next === null) return;
    e.preventDefault();
    setActive(Math.min(Math.max(next, 0), lastIdx));
  };

  const shown = active ?? lastIdx;
  const p = points[shown];
  const prev = shown > 0 ? points[shown - 1] : undefined;
  const change = prev ? formatChange(prev.value, p.value, unit) : null;
  const isProjection = p.status === "projection";
  const valueText = `${p.year}: ${formatWithUnit(p.value, unit)}${
    isProjection ? ", projection" : ""
  }`;

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label}, ${minYear} to ${maxYear}. Latest value ${formatWithUnit(last.value, unit)}. Year`}
        aria-valuemin={minYear}
        aria-valuemax={maxYear}
        aria-valuenow={p.year}
        aria-valuetext={valueText}
        aria-orientation="horizontal"
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? lastIdx)}
        onBlur={() => setActive(null)}
        className="rounded-sm"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${height}`}
          className="h-auto w-full cursor-crosshair"
          style={{ touchAction: "pan-y" }}
          aria-hidden="true"
          focusable="false"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-line"
                strokeWidth={STROKE.gridline}
                opacity={0.7}
              />
              <text
                x={PAD.left - 8}
                y={y(t) + 3}
                textAnchor="end"
                className="fill-ink-faint tabular text-[10px]"
              >
                {formatCompact(t)}
              </text>
            </g>
          ))}

          {/* A zero line matters when the series crosses it -- deflation reads
              very differently from slowing inflation. */}
          {zeroCrossing && (
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(0)}
              y2={y(0)}
              className="stroke-line-strong"
              strokeWidth={STROKE.reference}
            />
          )}

          {xTicks.map((t) => (
            <text
              key={t}
              x={x(t)}
              y={height - 6}
              textAnchor="middle"
              className="fill-ink-faint tabular text-[10px]"
            >
              {t}
            </text>
          ))}

          <path
            d={path}
            fill="none"
            className="stroke-series-1"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Only the latest point is marked at rest. Marking all sixty is noise. */}
          <circle
            cx={x(last.year)}
            cy={y(last.value)}
            r={3.5}
            className="fill-series-1"
          />

          {active !== null && (
            <g>
              <line
                x1={x(p.year)}
                x2={x(p.year)}
                y1={PAD.top}
                y2={PAD.top + plotH}
                className="stroke-line-strong"
                strokeWidth={STROKE.reference}
              />
              {/* Ringed in the page colour so the mark separates from the line
                  it sits on, in both themes. */}
              <circle
                cx={x(p.year)}
                cy={y(p.value)}
                r={4.5}
                className="fill-series-1 stroke-surface"
                strokeWidth={STROKE.active}
              />
            </g>
          )}
        </svg>
      </div>

      <p
        className="text-ink-soft tabular mt-2 min-h-[1.35rem]"
        style={{ fontSize: TYPE.body }}
      >
        <span className="text-ink font-medium">{p.year}</span>{" "}
        <span className="text-ink">{formatWithUnit(p.value, unit)}</span>
        {isProjection && <span className="text-ink-faint"> · projection</span>}
        {active !== null && change && change.direction !== "flat" && (
          <span className="text-ink-faint">
            {" "}
            · <span aria-hidden>{change.direction === "up" ? "↑" : "↓"}</span>{" "}
            {change.text.replace(/^[+-]/, "")} from {prev!.year}
          </span>
        )}
        {active === null && <span className="text-ink-faint"> · latest</span>}
      </p>
    </div>
  );
}
