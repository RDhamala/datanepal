"use client";

import { competitionRanks } from "@/lib/ranks";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/kit/Link";
import type { Metric, MetricMapFeature } from "@/components/MetricMap";
import { MapLabelLayer } from "@/components/MapLabels";
import { langOf } from "@/lib/lang";
import { visibleLabels } from "@/lib/visible-labels";
import { Readout, useSeen, useViewWidth } from "./motion";
import { phrase } from "@/lib/phrases";
import { numbers } from "@/lib/numbers";
import { COLOR, STROKE } from "@/lib/viz";

export type MeasureStyle = { accent: string; ramp: string[] };

type Row = { placeId: string; name: string; nameNe: string | null; href: string };

const ROW_H = 44;

/** Rows shown before a long ranking collapses behind "Show all". */
const DEFAULT_LIMIT = 10;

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
/*
  Label layers for the page as it arrives, before anything can measure it.

  The label set depends on how wide the map is drawn, and the server cannot
  know that. It lays out the full cartographic set, all 77 names, which is
  right beside the ranking on a desktop and on a phone prints every district
  name at 4-5px: an unreadable mat that a reader on 3G looks at for several
  seconds before scripts arrive, and that a reader without scripts never gets
  past.

  So under 761px the HTML also carries a phone layer, laid out for the
  narrowest map in its band (320px up to 479, 440px from 480), and site.css
  shows only the layer that matches. On a wider phone in the same band the
  names come out somewhat larger, never smaller. The full layer is still
  there and is what wider screens show, so every district keeps its name in
  the markup; check-index-pages counts it. Once the map has been measured,
  the single layer laid out for its real width replaces all of them. The
  bands match the 760px phone query below.
*/
const PRERENDER_TIERS = [
  { tier: "phone", pixels: 320, sparse: true },
  { tier: "large-phone", pixels: 440, sparse: true },
  { tier: "full", pixels: Infinity, sparse: false },
] as const;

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
  focusId,
  summary = false,
  previewRows = DEFAULT_LIMIT,
  notes,
  mobilePanel,
  groups = [],
  format,
  absent = "no data",
  ranking = true,
}: {
  /** False for estimates whose order is not certain (ADR-0017): no list and
   *  no rank beside a figure. The page then shows its own list with ranges. */
  ranking?: boolean;
  /** How values read, where the unit's own format would lose something: a
   *  share under 0.05% is not 0.0%. */
  format?: (value: number) => string;
  /** What a place without a figure reads as. */
  absent?: string;
  /** Parent outlines (provinces around districts), drawn as group
   *  boundaries over the shapes so 77 districts read as seven provinces. */
  groups?: string[];
  /** Only the compact place profiles switch between the two panels. */
  mobilePanel?: "Map" | "Rankings";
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
  /** The page's own place, outlined on the map and set in bold in the list. */
  focusId?: string;
  /**
   * Print the range of the selected measure below the map, recomputed when
   * the measure changes. Off where the page's own heading already states a
   * finding for a single measure.
   */
  summary?: boolean;
  previewRows?: number;
  /** A caveat per measure id, shown with that measure only. */
  notes?: Record<string, string>;
}) {
  const N = numbers;
  const sourceLine = source ?? "National Statistics Office, 2021 census";
  const [metricId, setMetricId] = useState(metrics[0]?.id ?? "");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const pixels = useViewWidth(mapRef, width, 200, 1500);
  // False until the map's drawn width has been observed. Set by its own
  // observer on the same element, so React commits it with the width above.
  const [measured, setMeasured] = useState(false);
  useEffect(() => {
    const el = mapRef.current?.parentElement;
    if (!el) return setMeasured(true);
    const ro = new ResizeObserver(() => {
      setMeasured(true);
      ro.disconnect();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [enlarged, setEnlarged] = useState(false);
  const [selected, setSelected] = useState("");
  // How the last press arrived: a touch previews before it navigates.
  const pointer = useRef<string>("mouse");
  // Centres of shapes drawn smaller than a fingertip at the current width,
  // measured after layout: they get a larger transparent tap area.
  const svgRef = useRef<SVGSVGElement>(null);
  const [tiny, setTiny] = useState<Record<string, { x: number; y: number }>>({});
  // SVG units per screen pixel, as drawn.
  const [unit, setUnit] = useState(1);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const drawn = svg.getBoundingClientRect().width;
    if (!drawn) return;
    const u = width / drawn;
    const next: Record<string, { x: number; y: number }> = {};
    for (const path of svg.querySelectorAll<SVGPathElement>("path[data-place]")) {
      const b = path.getBBox();
      if (Math.max(b.width, b.height) / u < 14)
        next[path.dataset.place!] = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
    setUnit(u);
    setTiny(next);
  }, [features, pixels, width, enlarged]);
  const finder = rows.length > 1;
  const areaName =
    noun === "districts"
      ? "district"
      : noun === "provinces"
        ? "province"
        : "local government";
  const showLarge = enlarged && pixels < 1100;
  // Keep nearby labels stable as the pointer moves across the map.
  const highlighted = selected || focusId;
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const sync = () => setPhone(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const labels = useMemo(
    () =>
      visibleLabels(
        features,
        width,
        height,
        showLarge ? width : pixels,
        highlighted,
        phone && !showLarge && features.length > 12,
      ),
    [features, width, height, showLarge, pixels, highlighted, phone],
  );
  const dots = useMemo(
    () => features.filter((f) => f.dot).map((f) => ({ x: f.dot!.x, y: f.dot!.y })),
    [features],
  );
  const alphabetical = useMemo(
    () => [...rows].sort((a, b) => a.name.localeCompare(b.name, "en")),
    [rows],
  );

  useEffect(() => {
    const frame = mapRef.current;
    if (!frame || !showLarge) return;
    const f = features.find((item) => item.placeId === selected);
    const point = f?.label ?? f?.dot;
    const x = point ? point.x / width : 0.5;
    const y = point ? point.y / height : 0.5;
    frame.scrollLeft = frame.scrollWidth * x - frame.clientWidth / 2;
    frame.scrollTop = frame.scrollHeight * y - frame.clientHeight / 2;
  }, [features, height, selected, showLarge, width]);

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
  const ranks = useMemo(
    () =>
      competitionRanks(
        rows.map(({ placeId: id }) => ({ id, value: metric.values[id] })),
      ),
    [rows, metric],
  );

  const vals = Object.values(metric.values);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const max = metric.id === "literacy_rate" ? 100 : hi;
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
  const noun1 = noun.charAt(0).toUpperCase() + noun.slice(1);
  // Only the first letter: "GDP", "Hindu" and "Middle East" keep their capitals.
  const metricLower = metric.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

  const fmt = (v: number | undefined, m: Metric = metric) =>
    v === undefined ? absent : (format?.(v) ?? N.withUnit(v, m.unit));

  // Keep the pick visible next to the select, including on an enlarged map.
  // Touch-generated hover on a different shape must not change the result.
  const pinned = phone && !!selected;
  // On a phone the first tap on a shape previews it, as choosing from the
  // dropdown does; tapping it again, or the preview's link, opens the
  // profile (audit F9). A mouse click still opens it straight away.
  function previewFirst(e: React.MouseEvent, placeId: string) {
    if (phone && pointer.current === "touch" && selected !== placeId) {
      e.preventDefault();
      setSelected(placeId);
    }
  }
  const current = pinned ? selected : (activeId ?? selected);
  const active = rows.find((r) => r.placeId === current);
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = result.current;
    if (!selected || !el) return;
    const frame = requestAnimationFrame(() => {
      const { top, bottom } = el.getBoundingClientRect();
      if (top < 140 || bottom > window.innerHeight - 12) {
        el.scrollIntoView({ block: "center", behavior: "instant" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  // The compact range follows the selected metric and yields to the active place.
  const top = ranked.find((r) => metric.values[r.placeId] !== undefined);
  const bottom = [...ranked]
    .reverse()
    .find((r) => metric.values[r.placeId] !== undefined);
  const note = notes?.[metric.id];

  // Collapse only when it saves a real stretch of rows: a district of eleven
  // local governments reads better whole than cut at ten with one behind a
  // button.
  const collapsible = ranked.length > previewRows + 5;
  const collapsed = collapsible && !expanded;
  const focusBeyond =
    collapsed &&
    focusId !== undefined &&
    ranked.findIndex((r) => r.placeId === focusId) >= previewRows;
  const listRows = collapsed ? previewRows + (focusBeyond ? 1 : 0) : ranked.length;

  return (
    <div className="district-explorer" data-large={showLarge}>
      {note && <p className="text-ink-soft mb-3 max-w-prose text-[13px]">{note}</p>}

      {metrics.length > 1 && (
        <div
          className="border-line mb-5 flex flex-wrap gap-x-7 border-b"
          role="group"
          aria-label="Measure shown on the map"
        >
          {metrics.map((m) => {
            const on = m.id === metric.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                onClick={() => setMetricId(m.id)}
                className={`-mb-px min-h-11 border-b-2 pt-1 pb-2.5 text-[14px] transition-colors ${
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
      )}

      <div
        className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]"
        data-map-only={!ranking || undefined}
      >
        {/* ------------------------------------------------------------ map */}
        <div data-hide-mobile={mobilePanel === "Rankings" || undefined}>
          {finder && (
            <div className="map-tools">
              <select
                aria-label={`Find a ${areaName} on the map`}
                value={selected}
                onChange={(event) => {
                  setActiveId(null);
                  setSelected(event.target.value);
                }}
              >
                <option value="">Find a {areaName}</option>
                {alphabetical.map((r) => (
                  <option key={r.placeId} value={r.placeId}>
                    {r.name}
                  </option>
                ))}
              </select>
              {pixels < 1100 && (
                <button
                  type="button"
                  aria-pressed={showLarge}
                  onClick={() => setEnlarged(!showLarge)}
                >
                  {showLarge ? "Fit map" : "Enlarge map"}
                </button>
              )}
            </div>
          )}
          {phone && (
            <div
              ref={result}
              aria-live="polite"
              aria-atomic="true"
              className={pinned ? "map-detail map-pick" : undefined}
            >
              {pinned && active && (
                <Link href={active.href}>
                  <span lang={langOf(active.name)}>{active.name}</span>
                  <strong>{fmt(metric.values[active.placeId])}</strong>
                  <span>
                    {metric.label}
                    {ranking && metric.values[active.placeId] !== undefined && (
                      <>
                        {" "}
                        · Rank {N.int(ranks.get(active.placeId)!)} of{" "}
                        {N.int(ranks.size)}
                      </>
                    )}
                  </span>
                  <span>View profile →</span>
                </Link>
              )}
            </div>
          )}
          {showLarge && (
            <p className="map-hint">
              Scroll to see more of the map, or choose a {areaName} to centre it.
            </p>
          )}
          <div
            ref={mapRef}
            className="map-frame"
            role={showLarge ? "region" : undefined}
            aria-label={showLarge ? `Enlarged ${areaName} map` : undefined}
            tabIndex={showLarge ? 0 : undefined}
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              className="block h-auto w-full"
              role="group"
              aria-label={phrase.mapAria(noun, metric.label)}
              onPointerLeave={() => setActiveId(null)}
              onPointerDown={(e) => {
                pointer.current = e.pointerType;
              }}
            >
              {/* The resting stroke, inherited; a shape writes its own only
                  when it is the focus or under the pointer. */}
              <g
                style={{
                  stroke: "var(--map-line, var(--color-line-strong))",
                  strokeWidth: 1,
                  strokeLinejoin: "round",
                }}
              >
                {features.map((f) => {
                  const v = metric.values[f.placeId];
                  const bin = binOf(v);
                  const on = f.placeId === current;
                  const mine = f.placeId === focusId;
                  const shape = (
                    <path
                      d={f.path}
                      data-place={f.placeId}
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
                      onFocus={() => setActiveId(f.placeId)}
                      onBlur={() => setActiveId(null)}
                      onClick={(e) => previewFirst(e, f.placeId)}
                    >
                      {shape}
                    </Link>
                  ) : (
                    <g key={f.placeId}>{shape}</g>
                  );
                })}
              </g>
              {groups.length > 0 && (
                <g
                  aria-hidden="true"
                  className="pointer-events-none"
                  data-groups=""
                  style={{
                    fill: "none",
                    // White like every other border, only wider.
                    stroke: COLOR.surface,
                    strokeWidth: 1.5 * STROKE.boundaryGroup,
                    strokeLinejoin: "round",
                  }}
                >
                  {groups.map((d, i) => (
                    <path key={i} d={d} vectorEffect="non-scaling-stroke" />
                  ))}
                </g>
              )}
              {/* A shape smaller than a fingertip gets a transparent disc about
                  32 px across on screen, above every shape so no neighbour
                  covers it (Bhaktapur is ~7 px wide on a phone). Pointer only:
                  the shape's own link is the keyboard and screen-reader stop. */}
              <g aria-hidden="true">
                {features
                  .filter((f) => f.href && (f.dot ?? tiny[f.placeId]))
                  .map((f) => {
                    const at = (f.dot ?? tiny[f.placeId])!;
                    return (
                      <Link
                        key={f.placeId}
                        href={f.href!}
                        tabIndex={-1}
                        onPointerEnter={() => setActiveId(f.placeId)}
                        onClick={(e) => previewFirst(e, f.placeId)}
                      >
                        <circle
                          cx={at.x}
                          cy={at.y}
                          r={16 * unit}
                          fill="transparent"
                          stroke="none"
                        />
                      </Link>
                    );
                  })}
              </g>
              <g className="pointer-events-none">
                {measured ? (
                  <MapLabelLayer
                    labels={labels.map((label) => ({
                      at: { x: label.x, y: label.y },
                      selected: label.placeId === selected,
                      lines: label.lines,
                      fontSize: label.fontSize,
                    }))}
                    dots={dots}
                  />
                ) : (
                  PRERENDER_TIERS.map(({ tier, pixels: guess, sparse }) => (
                    <g key={tier} className="map-label-tier" data-tier={tier}>
                      <MapLabelLayer
                        labels={visibleLabels(
                          features,
                          width,
                          height,
                          guess,
                          undefined,
                          sparse && features.length > 12,
                        ).map((label) => ({
                          at: { x: label.x, y: label.y },
                          selected: false,
                          lines: label.lines,
                          fontSize: label.fontSize,
                        }))}
                        dots={dots}
                      />
                    </g>
                  ))
                )}
              </g>
            </svg>
          </div>
          {!pinned && (
            <div className="map-detail">
              <Readout lines={finder ? 2 : 1}>
                {active ? (
                  <>
                    <Link href={active.href} lang={langOf(active.name)}>
                      {active.name}
                    </Link>
                    {" · "}
                    <strong>{fmt(metric.values[active.placeId])}</strong>
                    {ranking && ranks.has(active.placeId) && (
                      <span>
                        {" "}
                        ·{" "}
                        {phrase.ranksOn(
                          N.int(ranks.get(active.placeId)!),
                          N.int(ranks.size),
                          metricLower,
                        )}
                      </span>
                    )}
                  </>
                ) : summary && bottom && top && bottom !== top ? (
                  <span>
                    {bottom.name} {fmt(metric.values[bottom.placeId])} to {top.name}{" "}
                    {fmt(metric.values[top.placeId])}
                  </span>
                ) : (
                  <span>Select an area to open its profile.</span>
                )}
              </Readout>
            </div>
          )}
          <div className="map-key">
            <p className="text-ink-faint mt-0 mb-1.5 text-[11px]">
              {metric.label}
              {metric.unit?.name_en &&
              metric.unit.name_en.toLowerCase() !== metric.label.toLowerCase()
                ? metric.unit.symbol === "%"
                  ? " (%)"
                  : `, ${metric.unit.name_en.toLowerCase()}`
                : ""}
            </p>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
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
        {ranking && (
          <div ref={barsRef} data-hide-mobile={mobilePanel === "Map" || undefined}>
            <p className="text-ink-faint mb-3 text-[12px]">
              {collapsed && !focusBeyond
                ? `Top ${previewRows} ${noun}`
                : phrase.rankedBy(noun1, metricLower)}
            </p>
            {/*
            Long rankings collapse to the top rows behind a "Show all" button,
            the way RankList does, instead of the fixed-height inner scroll
            box this used to be. On a phone that box filled most of the screen
            and captured the swipe: 77 districts of inner scrolling before the
            page moved again. Hidden rows stay in the HTML (visibility, not
            unmounting), so every place keeps its link for a crawler and the
            reorder animation still has the rows; visibility also drops them
            from the tab order while they cannot be seen.
          */}
            {/* Place profiles show every row and remount for each indicator.
              Let their rows grow when long names wrap. */}
            <ol
              className="relative m-0 list-none p-0"
              style={mobilePanel ? undefined : { height: listRows * ROW_H }}
              aria-label={phrase.rankedBy(noun1, metric.label)}
            >
              {/* DOM order is rank order, so a screen reader reads the ranking
                as ranked; `top` is what animates when the order changes. */}
              {ranked.map((r, i) => {
                const v = metric.values[r.placeId];
                const on = r.placeId === current;
                // While collapsed, the page's own place stays visible below the
                // cut, in the slot after the top rows; its rank number says how
                // far down it really sits.
                const beyond = collapsed && i >= previewRows;
                const isFocus = r.placeId === focusId;
                const hidden = beyond && !isFocus;
                const slot = beyond && isFocus ? previewRows : i;
                return (
                  <li
                    key={r.placeId}
                    className={
                      mobilePanel ? undefined : "proto-slide absolute inset-x-0"
                    }
                    style={
                      mobilePanel
                        ? undefined
                        : {
                            top: hidden ? 0 : slot * ROW_H,
                            height: ROW_H,
                            ...(hidden && { visibility: "hidden" as const }),
                          }
                    }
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
                          className={`text-ink ${
                            r.placeId === focusId ? "font-semibold" : ""
                          }`}
                        >
                          <span className="rank-n">
                            {v === undefined ? "—" : N.int(ranks.get(r.placeId)!)}
                          </span>
                          <span lang={langOf(r.name)}>{r.name}</span>
                        </span>
                        <span className="text-ink tabular font-medium">{fmt(v)}</span>
                      </span>
                      <span className="rank-track">
                        <span
                          className="proto-grow block h-full rounded-full"
                          data-seen={seen}
                          style={{
                            width: `${
                              v === undefined || max <= 0
                                ? 0
                                : ((v / max) * 100).toFixed(2)
                            }%`,
                            background: style.accent,
                          }}
                        />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
            {collapsible && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((e) => !e)}
                className="text-ink-faint hover:text-ink mt-2 cursor-pointer text-[13px]"
              >
                <span className="border-line-strong border-b">
                  {expanded
                    ? `Show the top ${previewRows}`
                    : `Show all ${ranked.length} ${noun}`}
                </span>
              </button>
            )}
            <p className="border-line text-ink-faint mt-4 flex flex-wrap justify-between gap-x-4 border-t pt-2 text-[11px]">
              <span>
                <Link href="/datasets/" className="hit text-[13px]">
                  {sourceLine}
                </Link>
              </span>
            </p>
          </div>
        )}
        {!ranking && source && (
          <p className="cf-foot">
            <Link href="/datasets/" className="hit">
              {source}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
