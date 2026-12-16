"use client";

import { useRef, useState } from "react";
import { formatCompact, formatNumber } from "@/lib/format";
import { Tooltip, useSeen } from "./motion";

type Band = { band: string; female: number; male: number };

const FEMALE = "var(--color-series-1)";
const MALE = "var(--color-series-2)";

/** Leading number of a band label, so "80+" and "5-9" sort as ages. */
const startAge = (b: string) => Number(b.match(/\d+/)?.[0] ?? 0);

/**
 * Age and sex pyramid. Women on the left, men on the right, oldest at the top.
 * The bars grow out from the centre when the chart scrolls into view, and
 * pointing at an age band shows both counts and the band's share.
 */
export function Pyramid({ bands, caption }: { bands: Band[]; caption: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; w: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [ref, seen] = useSeen<SVGSVGElement>();

  const rows = [...bands].sort((a, b) => startAge(b.band) - startAge(a.band));
  const total = rows.reduce((s, r) => s + r.female + r.male, 0);
  const max = Math.max(...rows.flatMap((r) => [r.female, r.male]));

  const W = 560;
  const ROW = 15;
  const GAP = 3;
  const MID = 46;
  const TOP = 4;
  const H = TOP + rows.length * (ROW + GAP) + 20;
  const half = (W - MID) / 2;
  const len = (v: number) => (v / max) * (half - 26);
  const cx = W / 2;

  const point = (e: React.PointerEvent, i: number) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    setActive(i);
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, w: box.width });
  };

  const a = active !== null ? rows[active] : null;
  // Two round ticks per side, never past the longest bar.
  const mag = 10 ** Math.floor(Math.log10(max / 2));
  const step = Math.floor(max / 2 / mag) * mag;
  const ticks = [step, step * 2].filter((t) => t <= max);

  return (
    <div ref={boxRef} className="relative">
      <div className="mb-3 flex gap-4 text-[12px]">
        <Key color={FEMALE} label="Women" />
        <Key color={MALE} label="Men" />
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
        {rows.map((r, i) => {
          const y = TOP + i * (ROW + GAP);
          const dim = active !== null && active !== i;
          const delay = `${(rows.length - i) * 30}ms`;
          return (
            <g
              key={r.band}
              onPointerMove={(e) => point(e, i)}
              opacity={dim ? 0.35 : 1}
              className="transition-opacity"
            >
              <rect
                x={0}
                y={y - GAP / 2}
                width={W}
                height={ROW + GAP}
                fill="transparent"
              />
              <rect
                x={cx - MID / 2 - len(r.female)}
                y={y}
                width={len(r.female)}
                height={ROW}
                rx={1}
                fill={FEMALE}
                className="proto-bar-l"
                data-seen={seen}
                style={{ animationDelay: delay }}
              />
              <rect
                x={cx + MID / 2}
                y={y}
                width={len(r.male)}
                height={ROW}
                rx={1}
                fill={MALE}
                className="proto-bar-r"
                data-seen={seen}
                style={{ animationDelay: delay }}
              />
              <text
                x={cx}
                y={y + ROW - 3.5}
                textAnchor="middle"
                className="fill-ink-soft tabular text-[10.5px]"
              >
                {r.band}
              </text>
            </g>
          );
        })}
        {ticks.map((t) => (
          <g key={t} className="fill-ink-faint tabular text-[10.5px]">
            <text x={cx - MID / 2 - len(t)} y={H - 4} textAnchor="middle">
              {formatCompact(t)}
            </text>
            <text x={cx + MID / 2 + len(t)} y={H - 4} textAnchor="middle">
              {formatCompact(t)}
            </text>
          </g>
        ))}
      </svg>

      {a && tip && (
        <Tooltip x={tip.x} y={tip.y} width={tip.w}>
          <div className="text-ink font-semibold">Age {a.band}</div>
          <Row color={FEMALE} label="Women" value={formatNumber(a.female)} />
          <Row color={MALE} label="Men" value={formatNumber(a.male)} />
          <div className="text-ink-faint border-line mt-1.5 border-t pt-1.5">
            {(((a.female + a.male) / total) * 100).toFixed(1)}% of everyone
          </div>
        </Tooltip>
      )}

      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Age</th>
              <th scope="col">Women</th>
              <th scope="col">Men</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.band}>
                <th scope="row">{r.band}</th>
                <td>{formatNumber(r.female)}</td>
                <td>{formatNumber(r.male)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Key({ color, label }: { color: string; label: string }) {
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

export function Row({
  color,
  label,
  value,
}: {
  color: string;
  label: string;
  value: string;
}) {
  return (
    <div className="mt-1 flex items-center justify-between gap-4">
      <span className="text-ink-faint inline-flex items-center gap-1.5">
        <span
          className="inline-block h-2 w-2 rounded-full"
          style={{ background: color }}
        />
        {label}
      </span>
      <span className="text-ink tabular">{value}</span>
    </div>
  );
}
