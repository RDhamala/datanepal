"use client";

import { useState } from "react";
import { formatTicks, niceAxis } from "@/lib/chart-scale";
import type { Point } from "@/lib/place-stories";

export const blue = "#185596";
export const accent = "#bb2440";
export const land = "#94b5d5";
export const muted = "#4e6175";
export const rule = "#dfe3e8";
export const tint = "#f3f7fc";

export const one = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
export const signed = (n: number) => {
  // The sign follows the printed figure, so a tiny fall does not read as −0.0.
  const text = one.format(Math.abs(n));
  return (text === "0.0" ? "" : n > 0 ? "+" : "−") + text;
};
export const title = (s = "") => s.charAt(0).toUpperCase() + s.slice(1);
export const when = (p: Point) => p.label ?? String(p.year);
const isRate = (points: Point[]) => points.every((p) => p.text.includes("%"));

/** Change from one observation to a later one, in the unit a reader expects. */
export function change(points: Point[], from: number, to: number) {
  const [a, b] = [points[from]?.value, points[to]?.value];
  if (a == null || b == null || from === to) return "";
  if (isRate(points)) return signed(b - a) + " pp";
  // A balance that changes sign has no meaningful percentage.
  if (a <= 0 || b < 0) return "";
  // Past tenfold, a percentage is harder to read than the multiple.
  if (b / a >= 10) return Math.round(b / a).toLocaleString("en-US") + " times as much";
  return signed((100 * (b - a)) / a) + "%";
}

export function timeRows(points: Point[], status: string) {
  return points.map((p, i) => [
    when(p),
    p.text,
    title(p.status ?? status),
    change(points, i - 1, i) || "—",
  ]);
}

type Props = {
  name: string;
  points: Point[];
  /** Stems stand apart: each fiscal year is its own total. */
  style: "line" | "area" | "stems";
  /** For series that state one status for every point. */
  status: string;
  /** Money at each year's own prices: a change would read as real growth. */
  /** "count": yearly counts, where one event sets a year and a change says
   *  nothing about a trend. */
  nominal?: boolean | "count";
};

const [left, right, top, base] = [64, 422, 35, 189];

export function Timeline({ name, points, style, status: basis, nominal }: Props) {
  const last = points.length - 1;
  const [at, setAt] = useState(last);
  const values = points.map((p) => p.value);
  const axis = niceAxis(Math.min(0, ...values), Math.max(0, ...values), 5);
  const y = (v: number) =>
    base - ((base - top) * (v - axis.lo)) / (axis.hi - axis.lo || 1);
  const span = points[last].year - points[0].year || 1;
  const x = (i: number) =>
    left + ((right - left) * (points[i].year - points[0].year)) / span;
  const line = points
    .map((p, i) => {
      const joined = i > 0 && p.year - points[i - 1].year === 1;
      return (joined ? "L" : "M") + x(i) + " " + y(p.value);
    })
    .join("");
  const whole = line.lastIndexOf("M") === 0;
  const labels = formatTicks(axis.ticks).map((t) => t + (isRate(points) ? "%" : ""));
  // Label the ends, then interior years only where both neighbours have room.
  const step = points.length <= 5 ? 1 : Math.ceil(points.length / 4);
  const short = (p: Point) => p.label?.match(/\d{4}\/\d\d/)?.[0] ?? String(p.year);
  const shown: number[] = [0];
  for (let i = step; i < last; i += step)
    if (x(i) - x(shown.at(-1)!) >= 72 && x(last) - x(i) >= 72) shown.push(i);
  if (last > 0) shown.push(last);
  const active = points[at];
  // A figure still open to revision is drawn hollow.
  const open = (p: Point) => style === "stems" && p.status === "provisional";
  const status = title(active.status ?? basis);
  const delta = nominal ? "" : change(points, at - 1, at);
  const overall = nominal ? "" : change(points, 0, last);
  function key(e: React.KeyboardEvent) {
    const next = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(last, next)));
  }
  return (
    <div className="dn-time">
      {overall && (
        <div className="dn-range">
          <span>
            {when(points[0])} – {when(points[last])}
          </span>
          <b>{overall}</b>
        </div>
      )}
      <div
        role="slider"
        tabIndex={0}
        aria-label={name + " by year"}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={at}
        aria-valuetext={when(active) + ", " + active.text + ", " + status}
        onKeyDown={key}
      >
        <svg
          viewBox="-14 0 478 230"
          aria-hidden="true"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const target = (478 * (e.clientX - box.left)) / box.width - 14;
            let near = 0;
            points.forEach((_, i) => {
              if (Math.abs(x(i) - target) < Math.abs(x(near) - target)) near = i;
            });
            setAt(near);
          }}
        >
          {axis.ticks.map((t, i) => (
            <g key={t}>
              <line
                x1="57"
                x2="443"
                y1={y(t)}
                y2={y(t)}
                stroke={t ? rule : muted}
                strokeDasharray={t ? "2 4" : undefined}
              />
              <text x="47" y={y(t) + 5} textAnchor="end">
                {labels[i]}
              </text>
            </g>
          ))}
          {style === "area" && whole && last > 0 && (
            <path
              d={line + "L" + x(last) + " " + y(0) + "H" + left + "Z"}
              fill={tint}
            />
          )}
          {style !== "stems" && (
            <path
              d={line}
              fill="none"
              stroke={blue}
              strokeWidth="3"
              strokeLinejoin="round"
            />
          )}
          {points.map((p, i) => (
            <g key={p.year} fill={i === at ? accent : blue}>
              {style === "stems" && (
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={y(0)}
                  y2={y(p.value)}
                  stroke={i === at ? accent : blue}
                  strokeWidth="3"
                />
              )}
              {open(p) ? (
                <circle
                  cx={x(i)}
                  cy={y(p.value)}
                  r="6"
                  fill="white"
                  stroke={i === at ? accent : blue}
                  strokeWidth="3"
                />
              ) : (
                <circle
                  cx={x(i)}
                  cy={y(p.value)}
                  r={style === "stems" ? 7 : points.length > 30 ? 1.8 : 4}
                />
              )}
            </g>
          ))}
          {shown.map((i) => (
            <text key={i} x={x(i)} y="216" textAnchor="middle">
              {short(points[i])}
            </text>
          ))}
          {style !== "stems" && (
            <line
              x1={x(at)}
              x2={x(at)}
              y1="24"
              y2={base}
              stroke={accent}
              strokeDasharray="3 4"
            />
          )}
          <circle
            cx={x(at)}
            cy={y(active.value)}
            r="12"
            fill={accent}
            fillOpacity=".13"
          />
          <circle
            cx={x(at)}
            cy={y(active.value)}
            r="6"
            fill={open(active) ? "white" : accent}
            stroke={open(active) ? accent : "white"}
            strokeWidth={open(active) ? 3 : 2}
          />
        </svg>
      </div>
      {last > 0 && (
        <div className="dn-scrub">
          <button
            type="button"
            aria-label="Previous period"
            disabled={at === 0}
            onClick={() => setAt(at - 1)}
          >
            ←
          </button>
          <div aria-live="polite">
            {when(active)} · <b>{active.text}</b> · {status}
            <small>
              {delta
                ? delta + " since " + when(points[at - 1])
                : at === 0
                  ? "First period shown"
                  : nominal === true && "At that year’s prices"}
            </small>
          </div>
          <button
            type="button"
            aria-label="Next period"
            disabled={at === last}
            onClick={() => setAt(at + 1)}
          >
            →
          </button>
        </div>
      )}
    </div>
  );
}
