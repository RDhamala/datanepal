"use client";

import { TrendValue } from "./TrendValue";

import {
  annualLine,
  breaksIn,
  lineDomain,
  niceTicks,
  yearLabels,
} from "@/lib/chart-scale";
import { useId, useRef, useState } from "react";
import {
  formatChange,
  formatCompact,
  formatNumber,
  formatWithUnit,
} from "@/lib/format";
import type { Unit } from "@/lib/types";
import { Readout, useSeen, useViewWidth } from "./motion";

type Point = { year: number; value: number };

/** Exact figures for a tooltip: US$1,536, not the axis's US$1.5k. */
function exact(v: number, unit?: Unit) {
  if (unit?.unit_kind === "currency") {
    const sym = unit.symbol ?? "";
    return v >= 100 ? `${sym}${formatNumber(Math.round(v))}` : `${sym}${v.toFixed(2)}`;
  }
  return formatWithUnit(v, unit);
}

/**
 * A trend line in its topic's colour, with a tooltip at any year.
 *
 * Pointer: the guide snaps to the nearest year. Keyboard: the chart is one tab
 * stop with slider semantics; arrows step a year, Home and End jump to the
 * ends. A screen reader hears the year and value on each step through
 * aria-valuetext, so the visual tooltip can stay aria-hidden.
 */
export function LineCard({
  indicatorId,
  points,
  unit,
  label,
  color,
  headline = false,
  height = 170,
}: {
  indicatorId: string;
  points: Point[];
  unit?: Unit;
  label: string;
  /** A CSS colour, normally var(--color-topic-…). */
  color: string;
  headline?: boolean;
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = useViewWidth(svgRef);
  const [wrapRef, seen] = useSeen<HTMLDivElement>();
  const gradId = useId().replace(/:/g, "");

  if (points.length < 2) return null;

  const PAD = { top: 14, right: 14, bottom: 26, left: 44 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;

  const years = points.map((p) => p.year);
  const values = points.map((p) => p.value);
  const minYear = years[0];
  const maxYear = years[years.length - 1];
  const [rawLo, rawHi] = lineDomain(
    indicatorId,
    Math.min(...values),
    Math.max(...values),
    unit?.unit_kind === "ratio",
  );
  const { lo, hi, ticks } = niceTicks(rawLo, rawHi);

  const x = (yr: number) =>
    PAD.left + ((yr - minYear) / Math.max(maxYear - minYear, 1)) * plotW;
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const baseY = y(Math.max(lo, Math.min(0, hi)));

  const line = annualLine(
    points,
    (p) => p.year,
    (p) => x(p.year),
    (p) => y(p.value),
  );
  const sparse = points.some((pt, i) => i > 0 && pt.year > points[i - 1].year + 1);
  const yearsShown = yearLabels(minYear, maxYear, plotW);
  const area = `${line}L${x(maxYear)},${baseY}L${x(minYear)},${baseY}Z`;
  const lastIdx = points.length - 1;
  const breaks = breaksIn(indicatorId, minYear, maxYear);

  const select = (idx: number) => setActive(idx);

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || !box.width) return;
    const vx = ((e.clientX - box.left) / box.width) * W;
    const yr = minYear + ((vx - PAD.left) / plotW) * (maxYear - minYear);
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].year - yr) < Math.abs(points[best].year - yr)) best = i;
    }
    select(best);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const cur = active ?? lastIdx;
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -10,
      PageUp: 10,
    };
    let next: number | null = null;
    if (e.key in steps) next = cur + steps[e.key];
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = lastIdx;
    if (next === null) return;
    e.preventDefault();
    select(Math.min(Math.max(next, 0), lastIdx));
  };

  const clear = () => setActive(null);

  const shown = active ?? lastIdx;
  const p = points[shown];
  const prev = shown > 0 ? points[shown - 1] : undefined;
  const ratio = unit?.unit_kind === "ratio" && !unit.symbol?.startsWith("%");
  const change = prev
    ? formatChange(prev.value, p.value, ratio ? undefined : unit)
    : null;

  return (
    <div ref={wrapRef} className="relative">
      {headline && <TrendValue point={p} previous={prev} unit={unit} />}
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label}, ${minYear} to ${maxYear}. Year`}
        aria-valuemin={minYear}
        aria-valuemax={maxYear}
        aria-valuenow={p.year}
        aria-valuetext={`${p.year}: ${exact(p.value, unit)}`}
        onKeyDown={onKey}
        onFocus={() => select(active ?? lastIdx)}
        onBlur={clear}
        className="rounded-md"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${height}`}
          className="block h-auto w-full cursor-crosshair"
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
          <defs>
            <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>

          {ticks.map((t, i) => (
            <g key={i}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-line"
                strokeDasharray={i === 0 ? undefined : "2 4"}
              />
              <text
                x={PAD.left - 8}
                y={y(t) + 3.5}
                textAnchor="end"
                className="fill-ink-faint tabular text-[11px]"
              >
                {formatCompact(t)}
                {unit?.symbol?.startsWith("%") ? "%" : ""}
              </text>
            </g>
          ))}
          {yearsShown.map((t, i) => (
            <text
              key={t}
              x={x(t)}
              y={height - 6}
              textAnchor={
                i === 0 ? "start" : i === yearsShown.length - 1 ? "end" : "middle"
              }
              className="fill-ink-faint tabular text-[11px]"
            >
              {t}
            </text>
          ))}

          <path
            d={sparse ? undefined : area}
            fill={`url(#${gradId})`}
            className="proto-fade"
            data-seen={!headline && seen}
          />
          {sparse &&
            points.map((pt) => (
              <circle
                key={pt.year}
                cx={x(pt.year)}
                cy={y(pt.value)}
                r={2.5}
                fill={color}
              />
            ))}
          <path
            d={line}
            pathLength={1}
            fill="none"
            stroke={color}
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
            className="proto-draw"
            data-seen={!headline && seen}
          />

          {breaks.map((b) => {
            // Between the last year before the break and the first after it.
            const bx = x(b.year - 0.5);
            const roomLeft = bx - PAD.left > 36;
            return (
              <g key={b.year} className="series-break">
                <line
                  x1={bx}
                  x2={bx}
                  y1={PAD.top}
                  y2={PAD.top + plotH}
                  className="stroke-ink-faint"
                  strokeDasharray="3 3"
                />
                <text
                  x={roomLeft ? bx - 4 : bx + 4}
                  y={PAD.top + 8}
                  textAnchor={roomLeft ? "end" : "start"}
                  className="fill-ink-faint text-[10px]"
                >
                  Break
                </text>
              </g>
            );
          })}

          {active !== null && (
            <line
              x1={x(p.year)}
              x2={x(p.year)}
              y1={PAD.top}
              y2={PAD.top + plotH}
              className="stroke-line-strong"
            />
          )}
          <circle
            cx={x(p.year)}
            cy={y(p.value)}
            r={active !== null ? 5 : 3.5}
            fill={color}
            className="stroke-surface"
            strokeWidth={2}
          />
        </svg>
      </div>

      {!headline && (
        <Readout>
          <span className={active !== null ? "text-ink font-semibold" : undefined}>
            {p.year}
          </span>
          {" — "}
          <span className="tabular text-ink">{exact(p.value, unit)}</span>
          {change && change.direction !== "flat" && (
            <>
              {" · "}
              <span
                className="tabular"
                style={{
                  color:
                    change.direction === "up"
                      ? "var(--color-rise)"
                      : "var(--color-fall)",
                }}
              >
                {change.direction === "up" ? "▲" : "▼"}{" "}
                {change.text.replace(/^[+-]/, "")}
              </span>{" "}
              <span className="text-ink-faint">on {prev!.year}</span>
            </>
          )}
        </Readout>
      )}
      {breaks.map((b) => (
        <p key={b.year} className="text-ink-faint mt-1 text-xs">
          Break: {b.note}
        </p>
      ))}
    </div>
  );
}
