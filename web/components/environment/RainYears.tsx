"use client";

import { useState } from "react";
import { niceAxis } from "@/lib/chart-scale";
import { againstAverage } from "@/lib/rainfall";
import { gold } from "@/components/kit/topic";
import { blue, land, muted, rule } from "@/components/reader/time";

export type RainYear = { year: number; mm: number };

const [left, right, top, base] = [64, 446, 14, 194];

/** One column per monsoon, up or down from the long-run average. */
export function RainYears({
  name,
  years,
  average,
}: {
  name: string;
  years: RainYear[];
  average: number;
}) {
  const last = years.length - 1;
  const [at, setAt] = useState(last);
  const off = years.map((y) => (100 * (y.mm - average)) / average);
  const axis = niceAxis(Math.min(0, ...off), Math.max(0, ...off), 5);
  const y = (v: number) => base - ((base - top) * (v - axis.lo)) / (axis.hi - axis.lo);
  const step = (right - left) / years.length;
  const x = (i: number) => left + step * (i + 0.5);
  const active = years[at];
  const text = `${Math.round(active.mm).toLocaleString("en-US")} mm`;
  const compared = againstAverage(active.mm, average);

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
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${name} by year`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={at}
        aria-valuetext={`${active.year}, ${text}, ${compared}`}
        onKeyDown={key}
      >
        <svg
          viewBox="0 0 464 226"
          aria-hidden="true"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const target = (464 * (e.clientX - box.left)) / box.width;
            const i = Math.floor((target - left) / step);
            setAt(Math.max(0, Math.min(last, i)));
          }}
        >
          {axis.ticks.map((t) => (
            <g key={t}>
              <line
                x1={left - 6}
                x2={right}
                y1={y(t)}
                y2={y(t)}
                stroke={t ? rule : muted}
                strokeDasharray={t ? "2 4" : undefined}
              />
              <text x={left - 12} y={y(t) + 5} textAnchor="end">
                {t > 0 ? `+${t}%` : t < 0 ? `−${-t}%` : "0%"}
              </text>
            </g>
          ))}
          {off.map((v, i) => (
            <rect
              key={years[i].year}
              x={x(i) - step * 0.36}
              width={step * 0.72}
              y={Math.min(y(0), y(v))}
              height={Math.max(1, Math.abs(y(v) - y(0)))}
              rx="1.5"
              fill={i === at ? gold : v >= 0 ? blue : land}
            />
          ))}
          {years.map(
            (p, i) =>
              p.year % 10 === 0 && (
                <text key={p.year} x={x(i)} y="218" textAnchor="middle">
                  {p.year}
                </text>
              ),
          )}
        </svg>
      </div>
      <div className="dn-scrub">
        <button
          type="button"
          aria-label="Previous year"
          disabled={at === 0}
          onClick={() => setAt(at - 1)}
        >
          ←
        </button>
        <div aria-live="polite">
          {active.year} · <b>{text}</b>
          <small>{compared}</small>
        </div>
        <button
          type="button"
          aria-label="Next year"
          disabled={at === last}
          onClick={() => setAt(at + 1)}
        >
          →
        </button>
      </div>
    </div>
  );
}
