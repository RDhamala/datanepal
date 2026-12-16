"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Metric, MetricMapFeature } from "@/components/MetricMap";
import { MapLabelLayer } from "@/components/MapLabels";
import { langOf } from "@/lib/lang";
import { numbersFor, say, t as tr, type Locale } from "@/lib/i18n";
import { Tooltip, useSeen } from "./motion";

export type MeasureStyle = { accent: string; ramp: string[]; topic: string };

type Row = { placeId: string; name: string; nameNe: string | null; href: string };

const ROW_H = 44;

/**
 * Map and ranking for one measure at a time, switched with buttons.
 *
 * Switching recolours the map and slides the ranking into its new order, so
 * the reader sees which provinces moved. The tooltip lists every measure for
 * the province under the pointer, so comparing measures does not depend on
 * clicking through them.
 *
 * Every shape and every row is a real link. Highlighting follows focus as well
 * as hover, so a keyboard user gets the same linked view.
 */
export function ProvinceExplorer({
  features,
  metrics,
  rows,
  width,
  height,
  styles,
  noun = "provinces",
  source,
  bins = "linear",
  listHeight,
  focusId,
  locale = "en",
}: {
  locale?: Locale;
  features: MetricMapFeature[];
  metrics: Metric[];
  rows: Row[];
  width: number;
  height: number;
  styles: Record<string, MeasureStyle>;
  /** Plural, lower case: "provinces", "districts". */
  noun?: string;
  source?: string;
  /**
   * Linear suits seven provinces. Quantile suits 77 districts, whose
   * populations are heavy-tailed enough that equal intervals put most of the
   * map in the lowest class.
   */
  bins?: "linear" | "quantile";
  /** Cap the ranked list's height and scroll it, for long lists. */
  listHeight?: number;
  /** The page's own place, outlined on the map and set in bold in the list. */
  focusId?: string;
}) {
  const N = numbersFor(locale);
  const sourceLine = source ?? tr(locale, "source.nsoCensus");
  const [metricId, setMetricId] = useState(metrics[0]?.id ?? "");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; w: number } | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [barsRef, seen] = useSeen<HTMLDivElement>();

  const metric = metrics.find((m) => m.id === metricId) ?? metrics[0];
  const style = styles[metric.id];

  const ranked = useMemo(
    () =>
      [...rows].sort(
        (a, b) =>
          (metric.values[b.placeId] ?? -Infinity) -
          (metric.values[a.placeId] ?? -Infinity),
      ),
    [rows, metric],
  );
  const rankOf = (placeId: string, m: Metric) =>
    [...rows]
      .sort(
        (a, b) =>
          (m.values[b.placeId] ?? -Infinity) - (m.values[a.placeId] ?? -Infinity),
      )
      .findIndex((r) => r.placeId === placeId) + 1;

  const vals = Object.values(metric.values);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const max = hi;
  const breaks = useMemo(() => {
    const s = Object.values(metric.values).sort((a, b) => a - b);
    return [1, 2, 3, 4].map((i) => s[Math.floor((i / 5) * s.length)]);
  }, [metric]);
  const binOf = (v: number | undefined) =>
    v === undefined
      ? null
      : bins === "quantile"
        ? breaks.filter((b) => v >= b).length
        : Math.min(4, Math.floor(((v - lo) / Math.max(hi - lo, 1e-9)) * 5));
  const noun1 = locale === "ne" ? noun : noun.charAt(0).toUpperCase() + noun.slice(1);
  const metricLower = locale === "ne" ? metric.label : metric.label.toLowerCase();

  const fmt = (v: number | undefined, m: Metric = metric) =>
    v === undefined ? tr(locale, "label.noData") : N.withUnit(v, m.unit);

  const pointAt = (e: React.PointerEvent) => {
    const box = mapRef.current?.getBoundingClientRect();
    if (!box) return;
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, w: box.width });
  };
  const pointAtFeature = (f: MetricMapFeature) => {
    const box = mapRef.current?.getBoundingClientRect();
    const at = f.label ?? f.dot;
    if (!box || !at) return;
    const k = box.width / width;
    setTip({ x: at.x * k, y: at.y * k, w: box.width });
  };

  const active = rows.find((r) => r.placeId === activeId);

  return (
    <div>
      <div
        className="border-line mb-8 flex flex-wrap gap-x-7 border-b"
        role="group"
        aria-label={tr(locale, "map.measure")}
      >
        {metrics.map((m) => {
          const on = m.id === metric.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => setMetricId(m.id)}
              className={`-mb-px border-b-2 pt-1 pb-2.5 text-[14px] transition-colors ${
                on
                  ? "text-ink font-semibold"
                  : "text-ink-faint hover:text-ink border-transparent"
              }`}
              style={on ? { borderColor: styles[m.id].accent } : undefined}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* ------------------------------------------------------------ map */}
        <div>
          <div ref={mapRef} className="relative">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="block h-auto w-full"
              role="group"
              aria-label={say(locale, "mapAria", noun, metric.label)}
              onPointerLeave={() => {
                setActiveId(null);
                setTip(null);
              }}
            >
              {/* The resting stroke, inherited; a shape writes its own only
                  when it is the focus or under the pointer. */}
              <g
                style={{
                  stroke: "var(--color-line-strong)",
                  strokeWidth: 1,
                  strokeLinejoin: "round",
                }}
              >
                {features.map((f) => {
                  const v = metric.values[f.placeId];
                  const bin = binOf(v);
                  const on = f.placeId === activeId;
                  const mine = f.placeId === focusId;
                  const shape = (
                    <path
                      d={f.path}
                      className="proto-fill"
                      style={{
                        fill:
                          bin === null ? "var(--color-surface-inset)" : style.ramp[bin],
                        ...((on || mine) && {
                          stroke: "var(--color-ink)",
                          strokeWidth: on ? 2 : 2.5,
                        }),
                      }}
                    />
                  );
                  return f.href ? (
                    <Link
                      key={f.placeId}
                      href={f.href}
                      aria-label={`${f.name}, ${metric.label} ${fmt(v)}`}
                      onPointerEnter={() => setActiveId(f.placeId)}
                      onPointerMove={pointAt}
                      onFocus={() => {
                        setActiveId(f.placeId);
                        pointAtFeature(f);
                      }}
                      onBlur={() => {
                        setActiveId(null);
                        setTip(null);
                      }}
                    >
                      {shape}
                    </Link>
                  ) : (
                    <g key={f.placeId}>{shape}</g>
                  );
                })}
              </g>
              <g className="pointer-events-none hidden sm:block">
                <MapLabelLayer
                  labels={features
                    .filter((f) => f.label)
                    .map((f) => ({
                      at: { x: f.label!.x, y: f.label!.y },
                      lines: f.label!.lines,
                      fontSize: f.label!.fontSize,
                    }))}
                  dots={features
                    .filter((f) => f.dot)
                    .map((f) => ({ x: f.dot!.x, y: f.dot!.y }))}
                  locale={locale}
                />
              </g>
            </svg>

            {active && tip && (
              <Tooltip x={tip.x} y={tip.y} width={tip.w}>
                <div className="text-ink text-[13px] font-semibold">
                  <span lang={langOf(active.name, locale)}>{active.name}</span>
                  {locale === "en" && active.nameNe && (
                    <span lang="ne" className="text-ink-faint ne ml-1.5 font-normal">
                      {active.nameNe}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 space-y-1">
                  {metrics.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-4">
                      <span className="text-ink-faint flex items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ background: styles[m.id].accent }}
                        />
                        {m.label}
                      </span>
                      <span
                        className={`tabular ${m.id === metric.id ? "text-ink font-semibold" : "text-ink-soft"}`}
                      >
                        {fmt(m.values[active.placeId], m)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="text-ink-faint border-line mt-1.5 border-t pt-1.5">
                  {say(
                    locale,
                    "ranksOn",
                    N.int(rankOf(active.placeId, metric)),
                    N.int(rows.length),
                    metricLower,
                  )}
                </div>
              </Tooltip>
            )}
          </div>

          <div className="mt-4 max-w-sm">
            <div className="flex h-2 overflow-hidden">
              {style.ramp.map((c) => (
                <span key={c} className="proto-fill flex-1" style={{ background: c }} />
              ))}
            </div>
            <div className="text-ink-faint tabular mt-1.5 flex justify-between text-[11px]">
              {bins === "quantile" ? (
                [lo, ...breaks, hi].map((v, i) => <span key={i}>{N.compact(v)}</span>)
              ) : (
                <>
                  <span>{fmt(lo)}</span>
                  <span>{fmt(hi)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------ ranking */}
        <div ref={barsRef}>
          <p className="text-ink-faint mb-3 text-[12px]">
            {say(locale, "rankedBy", noun1, metricLower)}
          </p>
          <div
            className={listHeight ? "overflow-y-auto pr-2" : undefined}
            style={listHeight ? { maxHeight: listHeight } : undefined}
          >
            <ol
              className="relative m-0 list-none p-0"
              style={{ height: ranked.length * ROW_H }}
              aria-label={say(locale, "rankedBy", noun1, metric.label)}
            >
              {/* DOM order is rank order, so a screen reader reads the ranking
                as ranked; `top` is what animates when the order changes. */}
              {ranked.map((r, i) => {
                const v = metric.values[r.placeId];
                const on = r.placeId === activeId;
                return (
                  <li
                    key={r.placeId}
                    className="proto-slide absolute inset-x-0"
                    style={{ top: i * ROW_H, height: ROW_H }}
                  >
                    <Link
                      href={r.href}
                      onPointerEnter={() => setActiveId(r.placeId)}
                      onPointerLeave={() => setActiveId(null)}
                      onFocus={() => setActiveId(r.placeId)}
                      onBlur={() => setActiveId(null)}
                      className={on ? "rank-link bg-surface-sunken" : "rank-link"}
                    >
                      <span className="rank-line">
                        <span
                          className={`text-ink ${r.placeId === focusId ? "font-semibold" : ""}`}
                        >
                          <span className="rank-n">{N.int(i + 1)}</span>
                          <span lang={langOf(r.name, locale)}>{r.name}</span>
                        </span>
                        <span className="text-ink tabular font-medium">{fmt(v)}</span>
                      </span>
                      <span className="rank-track">
                        <span
                          className="proto-grow block h-full"
                          data-seen={seen}
                          style={{
                            width: `${v === undefined ? 0 : Math.max((v / max) * 100, 1).toFixed(1)}%`,
                            background: style.accent,
                          }}
                        />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
          <p className="border-line text-ink-faint mt-4 border-t pt-2 text-[11px]">
            {tr(locale, "label.source")}: {sourceLine}
          </p>
        </div>
      </div>
    </div>
  );
}
