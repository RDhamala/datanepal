"use client";

import { competitionRanks } from "@/lib/ranks";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { StripMeasure, StripLevel } from "@/lib/strips";
import type { Unit } from "@/lib/types";
import { Readout } from "@/components/prototype/motion";
import { phrase } from "@/lib/phrases";
import { numbers } from "@/lib/numbers";

export type StripPoint = { id: string; name: string; value: number };
export type StripMark = { label: string; value: number };

/**
 * Peers kept out of the page. A local-government page drew 2,271 peer dots
 * inline, and carried the same records again in its RSC payload: 186 KB of
 * markup and most of the rest of a 563 KB page, repeated on 753 pages. The
 * peers now live in one shared module per level, which the browser
 * fetches once and caches across every page that uses it.
 */
export type StripSource = {
  measure: StripMeasure;
  level: StripLevel;
  count: number;
  min: number;
  max: number;
  focus?: StripPoint;
  focusRank?: number;
};

const EMPTY: StripPoint[] = [];
const cache = new Map<string, Promise<StripPoint[]>>();
function load({ measure, level }: StripSource) {
  const key = measure + "-" + level;
  let hit = cache.get(key);
  if (!hit) {
    const data =
      level === "local"
        ? import("@/generated/local.json")
        : import("@/generated/district.json");
    hit = data
      .then(({ default: rows }) =>
        (rows as (string | number)[][])
          .map(([id, name, people, households, literacy]) => {
            const value =
              measure === "people-per-household"
                ? Number(people) / Number(households)
                : Number(measure === "literacy_rate" ? literacy : people);
            return {
              id: String(id),
              name: String(name),
              value: Math.round(value * 1e4) / 1e4,
            };
          })
          .sort((a, b) => b.value - a.value),
      )
      .catch(() => []);
    cache.set(key, hit);
  }
  return hit;
}

const W = 600;
const PAD_X = 10;

/**
 * One readout shared by a stack of strips. Strips on their own render their
 * own fixed readout line; in a stack of rows on one scale that would reserve
 * an empty line per row, so the stack wraps its rows in a StripGroup and the
 * hovered strip, whichever it is, writes into the single line underneath.
 */
const StripGroupContext = createContext<
  ((readout: React.ReactNode | null) => void) | null
>(null);

export function StripGroup({
  children,
  idle,
}: {
  children: React.ReactNode;
  /** What the shared line says when nothing is pointed at. */
  idle?: React.ReactNode;
}) {
  const [readout, setReadout] = useState<React.ReactNode | null>(null);
  return (
    <StripGroupContext.Provider value={setReadout}>
      {children}
      <Readout>{readout ?? idle}</Readout>
    </StripGroupContext.Provider>
  );
}

/**
 * Every peer as a grey dot, this place in colour, its parent and Nepal as ticks.
 *
 * Borrowed from ONS Explore Local Statistics. One row shows rank and spread
 * without a sentence: where the place sits, how far it is from the middle,
 * and how bunched the others are. Dots that share a column stack outwards
 * from the centre line, so dense ranges read as thick.
 *
 * Mark labels that would collide go on a second line. That is the fix for
 * the old benchmark bars, where "76.2% Nepal" printed on top of "75.8%".
 *
 * It is a drawing (role="img") with the finding in its label; the exact
 * values for every peer are in the figure's Table tab.
 */
export function DotStrip({
  points: inline = EMPTY,
  source,
  focusId,
  marks = [],
  unit,
  accent,
  label,
  noun,
  scale = "linear",
  height: heightProp = 46,
  domain: domainProp,
  showMarkLabels = true,
  showAxis = true,
  idle,
}: {
  points?: StripPoint[];
  /** Load the peers from a shared file instead of the page. */
  source?: StripSource;
  focusId?: string;
  marks?: StripMark[];
  unit?: Unit;
  accent: string;
  /** The measure, for the accessible name. */
  label: string;
  /** Plural noun for the peers: "local governments". */
  noun: string;
  /** Log for heavy-tailed counts such as population. */
  scale?: "linear" | "log";
  height?: number;
  /** A shared range, so several strips stacked together read on one scale. */
  domain?: [number, number];
  /** In a stack of strips, label the marks on the first row only. */
  showMarkLabels?: boolean;
  /** In a stack of strips, print the range on the last row only. */
  showAxis?: boolean;
  /** What the readout line says when nothing is pointed at. */
  idle?: React.ReactNode;
}) {
  // A handful of peers (seven provinces) reads as a few marks, not a swarm:
  // bigger, darker dots on a shorter strip.
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<StripPoint[] | null>(null);
  useEffect(() => {
    if (!source) return;
    let live = true;
    const request = () => {
      load(source).then((rows) => live && setLoaded(rows));
    };
    // Hidden charts can wait until the reader opens this topic.
    const topic = ref.current?.closest<HTMLDetailsElement>("details.profile-more");
    if (topic && !topic.open) topic.addEventListener("toggle", request, { once: true });
    else request();
    return () => {
      topic?.removeEventListener("toggle", request);
      live = false;
    };
  }, [source]);
  const points = source ? (loaded ?? EMPTY) : inline;
  const count = source?.count ?? points.length;
  const domain =
    domainProp ?? (source ? ([source.min, source.max] as [number, number]) : undefined);

  const few = count <= 12;
  const height = few ? Math.min(heightProp, 26) : heightProp;
  const [hover, setHover] = useState<StripPoint | null>(null);
  const groupReadout = useContext(StripGroupContext);

  // The SVG scales with its container, so its text would shrink to 6px on a
  // phone. `k` grows the text back to its intended size. It starts at 1 on
  // the server and in the first client render, so hydration still matches.
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (w) setK(Math.max(1, Math.min(1.8, W / w)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const FS = 11 * k;
  const N = numbers;

  const ranked = useMemo(() => [...points].sort((a, b) => b.value - a.value), [points]);
  const rank = competitionRanks(ranked);
  const focus = source?.focus ?? points.find((p) => p.id === focusId);

  const all = [
    ...points.map((p) => p.value),
    ...marks.map((m) => m.value),
    ...(domain ?? []),
  ];
  const t = (v: number) => (scale === "log" ? Math.log10(Math.max(v, 1)) : v);
  const lo = Math.min(...all.map(t));
  const hi = Math.max(...all.map(t));
  // Rounded: Math.log10 differs in its last bits between Node and browsers,
  // and an unrounded coordinate is a hydration mismatch.
  const x = (v: number) =>
    Math.round(
      (PAD_X + ((t(v) - lo) / Math.max(hi - lo, 1e-9)) * (W - 2 * PAD_X)) * 100,
    ) / 100;

  // Mark labels sit above the strip; two lines when they would overlap.
  const LABEL_ROW = 13 * k;
  const placedMarks = useMemo(() => {
    const sorted = [...marks]
      .map((m) => ({ ...m, x: x(m.value) }))
      .sort((a, b) => a.x - b.x);
    const lastEnd = [-Infinity, -Infinity];
    return sorted.map((m) => {
      const text = `${m.label} ${N.withUnit(m.value, unit)}`;
      const w = text.length * 6.2 * k;
      const anchor = m.x < w / 2 ? "start" : m.x > W - w / 2 ? "end" : "middle";
      const left = anchor === "start" ? m.x : anchor === "end" ? m.x - w : m.x - w / 2;
      const line = left > lastEnd[0] + 6 ? 0 : 1;
      lastEnd[line] = left + w;
      return { ...m, text, anchor, line };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, unit, lo, hi, k]);
  const labelLines = !showMarkLabels
    ? 0
    : placedMarks.some((m) => m.line === 1)
      ? 2
      : marks.length
        ? 1
        : 0;
  const top = labelLines * LABEL_ROW + (labelLines ? 4 : 0);
  const H = top + height + (showAxis ? 8 + FS : 4);
  const mid = top + height / 2;

  // Stack dots that share a column, alternating above and below the centre.
  const R = count > 200 ? 1.9 : count > 40 ? 2.6 : few ? 5 : 3.4;
  const dots = useMemo(() => {
    const col = R * 2 + 0.3;
    const cols = new Map<number, number>();
    const raw = ranked.map((p) => {
      const cx = x(p.value);
      const k = Math.round(cx / col);
      const n = cols.get(k) ?? 0;
      cols.set(k, n + 1);
      return { p, cx, n };
    });
    const maxHalf = Math.max(1, Math.ceil((Math.max(...cols.values()) - 1) / 2));
    const step = Math.min(col, (height / 2 - R) / maxHalf);
    return raw.map(({ p, cx, n }) => {
      const off = n === 0 ? 0 : Math.ceil(n / 2) * step * (n % 2 ? -1 : 1);
      return { p, cx, cy: Math.round((mid + off) * 100) / 100 };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranked, lo, hi, height, mid, R]);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || !box.width) return;
    const k = box.width / W;
    const vx = (e.clientX - box.left) / k;
    const vy = (e.clientY - box.top) / k;
    let best = dots[0];
    let bestD = Infinity;
    for (const d of dots) {
      const dd = (d.cx - vx) ** 2 + ((d.cy - vy) * 0.6) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = d;
      }
    }
    if (!best || bestD > 400) return setHover(null);
    setHover(best.p);
  };

  const fmt = (v: number) => N.withUnit(v, unit);
  const focusRank = source?.focusRank ?? (focus ? rank.get(focus.id) : undefined);
  const rangeLo = source ? source.min : (ranked.at(-1)?.value ?? 0);
  const rangeHi = source ? source.max : (ranked[0]?.value ?? 0);
  const aria =
    focus && focusRank
      ? phrase.stripAria(
          label,
          focus.name,
          fmt(focus.value),
          N.ordinal(focusRank),
          N.int(count),
          noun,
          fmt(rangeLo),
          fmt(rangeHi),
        )
      : phrase.stripAriaRange(label, N.int(count), noun, fmt(rangeLo), fmt(rangeHi));

  const readout = hover ? (
    <>
      <span className="text-ink font-semibold">{hover.name}</span>
      {" — "}
      <span className="tabular text-ink">{fmt(hover.value)}</span>
      {rank.get(hover.id) !== undefined && (
        <span className="text-ink-faint">
          {" · "}
          {phrase.rankShort(N.ordinal(rank.get(hover.id)!), N.int(count))}
        </span>
      )}
    </>
  ) : null;
  // A strip inside a StripGroup writes into the group's shared line instead
  // of drawing its own; set in an effect, since it is the group's state.
  useEffect(() => {
    if (groupReadout) groupReadout(readout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupReadout, hover]);

  return (
    <div ref={ref} className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={aria}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") setHover(null);
        }}
        style={{ touchAction: "pan-y" }}
      >
        <line x1={PAD_X} x2={W - PAD_X} y1={mid} y2={mid} className="stroke-line" />

        {dots.map((d) => (
          <circle
            key={d.p.id}
            cx={d.cx}
            cy={d.cy}
            r={hover?.id === d.p.id ? R + 1.5 : R}
            className={hover?.id === d.p.id ? "fill-ink" : "fill-ink-faint"}
            fillOpacity={hover?.id === d.p.id ? 1 : few ? 0.6 : 0.42}
          />
        ))}

        {/* Rules first, then every label over them with a surface halo, so a
            first-row rule never strikes through a second-row label. */}
        {placedMarks.map((m) => (
          <line
            key={m.label}
            x1={m.x}
            x2={m.x}
            y1={showMarkLabels ? (m.line + 1) * LABEL_ROW + 1 : 0}
            y2={top + height}
            className="stroke-ink"
            strokeWidth={1.25}
          />
        ))}
        {(showMarkLabels ? placedMarks : []).map((m) => (
          <text
            key={m.label}
            x={m.x}
            y={(m.line + 1) * LABEL_ROW - 3}
            textAnchor={m.anchor}
            className="fill-ink-soft stroke-surface tabular"
            strokeWidth={4 * k}
            strokeLinejoin="round"
            style={{ fontSize: FS, paintOrder: "stroke" }}
          >
            {m.text}
          </text>
        ))}

        {focus && (
          <circle
            cx={x(focus.value)}
            cy={mid}
            r={R + 3.4}
            fill={accent}
            className="stroke-surface"
            strokeWidth={2}
          />
        )}

        {showAxis && (
          <>
            <text
              x={PAD_X}
              y={H - 3}
              className="fill-ink-faint tabular"
              style={{ fontSize: FS }}
            >
              {N.compact(domain ? domain[0] : rangeLo)}
              {scale === "log" ? ` (${"log scale"})` : ""}
            </text>
            <text
              x={W - PAD_X}
              y={H - 3}
              textAnchor="end"
              className="fill-ink-faint tabular"
              style={{ fontSize: FS }}
            >
              {N.compact(domain ? domain[1] : rangeHi)}
            </text>
          </>
        )}
      </svg>

      {!groupReadout && <Readout>{readout ?? idle}</Readout>}
    </div>
  );
}
