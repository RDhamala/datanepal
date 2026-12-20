"use client";

import { useRef, useState } from "react";
import { Readout, useSeen, useViewWidth } from "./motion";
import { phrase } from "@/lib/phrases";
import { numbers } from "@/lib/numbers";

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
export function Pyramid({
  bands,
  caption,
  finding,
}: {
  bands: Band[];
  caption: string;
  /** The finding sentence, appended to the accessible name: a label that
      only announces the chart's topic withholds what it shows. */
  finding?: string;
}) {
  const N = numbers;
  const band = (b: string) => b;
  const WOMEN = "Women";
  const MEN = "Men";
  const [active, setActive] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [ref, seen] = useSeen<SVGSVGElement>();

  const rows = [...bands].sort((a, b) => startAge(b.band) - startAge(a.band));
  const total = rows.reduce((s, r) => s + r.female + r.male, 0);
  const max = Math.max(...rows.flatMap((r) => [r.female, r.male]));

  const W = useViewWidth(ref, 560, 260, 780);
  if (!rows.length) return null;
  const ROW = W < 460 ? 20 : 17;
  const GAP = 3;
  const MID = 48;
  const TOP = 4;
  const H = TOP + rows.length * (ROW + GAP) + 20;
  const half = (W - MID) / 2;
  const len = (v: number) => (v / max) * (half - 26);
  const cx = W / 2;

  const point = (_e: React.PointerEvent, i: number) => setActive(i);

  const selected = active ?? 0;
  const current = rows[selected];
  const onKey = (e: React.KeyboardEvent) => {
    const next: Record<string, number> = {
      ArrowDown: selected + 1,
      ArrowUp: selected - 1,
      ArrowLeft: selected - 1,
      ArrowRight: selected + 1,
      Home: 0,
      End: rows.length - 1,
    };
    if (!Object.hasOwn(next, e.key)) return;
    e.preventDefault();
    setActive(Math.max(0, Math.min(rows.length - 1, next[e.key])));
  };
  const a = active !== null ? rows[active] : null;
  // Two round ticks per side, never past the longest bar.
  const mag = 10 ** Math.floor(Math.log10(max / 2));
  const step = Math.floor(max / 2 / mag) * mag;
  const ticks = [step, step * 2].filter((t) => t <= max);

  return (
    <div ref={boxRef} className="relative">
      <div className="mb-3 flex justify-between gap-4 text-[13px]">
        <Key color={FEMALE} label={WOMEN} />
        <Key color={MALE} label={MEN} />
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={finding ? `${caption.replace(/[.\s]+$/, "")}. ${finding}` : caption}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={rows.length - 1}
        aria-valuenow={selected}
        aria-valuetext={`${phrase.ageBand(current.band)}. Women ${N.int(current.female)}, men ${N.int(current.male)}`}
        onFocus={() => setActive((previous) => previous ?? 0)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
      >
        <svg
          ref={ref}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          aria-hidden="true"
          onPointerLeave={(e) => {
            if (e.pointerType !== "touch") setActive(null);
          }}
        >
          {rows.map((r, i) => {
            const y = TOP + i * (ROW + GAP);
            const delay = `${(rows.length - i) * 30}ms`;
            return (
              <g
                key={r.band}
                onPointerDown={(e) => point(e, i)}
                onPointerMove={(e) => point(e, i)}
              >
                <rect
                  x={0}
                  y={y - GAP / 2}
                  width={W}
                  height={ROW + GAP}
                  fill={active === i ? "var(--color-selected)" : "transparent"}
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
                  y={y + ROW / 2 + 4}
                  textAnchor="middle"
                  className="fill-ink-soft tabular text-[12px]"
                >
                  {band(r.band)}
                </text>
              </g>
            );
          })}
          {ticks.map((t) => (
            <g key={t} className="fill-ink-faint tabular text-[12px]">
              <text x={cx - MID / 2 - len(t)} y={H - 4} textAnchor="middle">
                {N.compact(t)}
              </text>
              <text x={cx + MID / 2 + len(t)} y={H - 4} textAnchor="middle">
                {N.compact(t)}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <Readout lines={2}>
        {a && (
          <>
            <span className="text-ink font-semibold">
              {phrase.ageBand(band(a.band))}
            </span>
            {" — "}
            {WOMEN} <span className="tabular text-ink">{N.int(a.female)}</span>
            {" · "}
            {MEN} <span className="tabular text-ink">{N.int(a.male)}</span>
            <span className="text-ink-faint">
              {" · "}
              {phrase.shareOfEveryone(N.fixed(((a.female + a.male) / total) * 100, 1))}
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
