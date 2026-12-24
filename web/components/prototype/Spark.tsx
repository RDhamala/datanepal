"use client";

import { gold } from "../kit/topic";
import { useSeen } from "./motion";

/** A sparkline that draws in when it scrolls into view, its latest year in gold. */
export function Spark({
  points,
  color,
  width = 120,
  height = 36,
}: {
  points: { year: number; value: number }[];
  color: string;
  width?: number;
  height?: number;
}) {
  const [ref, seen] = useSeen<SVGSVGElement>();
  if (points.length < 3) return null;
  const vs = points.map((p) => p.value);
  const lo = Math.min(...vs);
  const span = Math.max(...vs) - lo || 1;
  const pad = 3;
  const x = (i: number) => pad + (i / (points.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - ((v - lo) / span) * (height - pad * 2);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join("");
  const last = points.length - 1;
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={d}
        pathLength={1}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="proto-draw"
        data-seen={seen}
      />
      <circle cx={x(last)} cy={y(vs[last])} r={3} fill={gold} />
    </svg>
  );
}
