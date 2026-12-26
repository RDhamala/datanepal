"use client";

import { useState } from "react";
import outlines from "@/lib/atlas/districts.json";
import { niceAxis } from "@/lib/chart-scale";
import { type Place, type Point } from "@/lib/place-stories";
import { gold, hues, readerRamp } from "../kit/topic";
import { share, total, type Part, type Peer } from "./parts";
import { blue, muted, one, pale, rule, signed, when } from "./time";

/* Drawings that wait behind a tab or a data file, so the first load leaves them
   out. The two maps also carry the district outlines. */

// Circle centres, placed by eye inside each province on the atlas drawing.
const centres: Record<string, [number, number]> = {
  koshi: [742, 375],
  madhesh: [585, 418],
  bagmati: [545, 330],
  gandaki: [405, 262],
  lumbini: [285, 310],
  karnali: [240, 160],
  "sudur-paschim": [95, 150],
};
const districtShapes = Object.entries(outlines);

function ProvinceKeys({
  rows,
  at,
  setAt,
  counts,
}: {
  rows: Peer[];
  at: number;
  setAt: (i: number) => void;
  /** Print each figure. The drawing names its provinces, so no numbers are needed. */
  counts?: boolean;
}) {
  return (
    <div className="dn-numbers">
      {rows.map((r, i) => (
        <button
          type="button"
          key={r.place.id}
          aria-pressed={i === at}
          onClick={() => setAt(i)}
        >
          {!counts && <b>{i + 1}</b>}
          <span>
            {r.place.name}
            {counts && <small>{r.text}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function ProvinceCircles({ rows, whole }: { rows: Peer[]; whole: number }) {
  const [at, setAt] = useState(0);
  const max = Math.max(...rows.map((r) => r.value));
  const own = rows[at];
  return (
    <>
      <svg
        className="dn-circles"
        viewBox="-6 -6 852 500"
        role="img"
        aria-label="Population by province. Circle area represents population."
      >
        {rows.map((r, i) => {
          const shapes = districtShapes.filter(([k]) =>
            k.startsWith(r.place.path + "/"),
          );
          const fill = i === at ? "#fbe6c8" : "#e6eff7";
          const d = shapes.map(([, s]) => s.d).join("");
          return (
            <g key={r.place.id} onClick={() => setAt(i)}>
              <path d={d} fill="white" stroke="white" strokeWidth="6" />
              <path d={d} fill={fill} stroke={fill} />
            </g>
          );
        })}
        {rows.map((r, i) => {
          const [cx, cy] = centres[r.place.path];
          const size = 46 * Math.sqrt(r.value / max);
          return (
            <g key={r.place.id} onClick={() => setAt(i)}>
              <circle
                cx={cx}
                cy={cy}
                r={size}
                fill={i === at ? gold : "#7c9fc7"}
                stroke="white"
                strokeWidth="2.5"
              />
              <text
                x={cx}
                y={r.place.path === "bagmati" ? cy - size - 10 : cy + size + 26}
                textAnchor="middle"
                fontWeight={i === at ? 600 : 500}
                fill="#142336"
              >
                {r.place.name}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="dn-read" aria-live="polite">
        <b>{own.place.name}</b> {own.text} people, {share(own.value, whole)} of Nepal.
      </p>
      <ProvinceKeys rows={rows} at={at} setAt={setAt} counts />
    </>
  );
}

export function ProvinceScatter({ rows }: { rows: Peer[] }) {
  const [at, setAt] = useState(0);
  const rates = rows.map((r) => r.place.values[0]);
  const people = niceAxis(0, Math.max(...rows.map((r) => r.value)), 8);
  const rate = niceAxis(Math.min(...rates) - 1, Math.max(...rates) + 1, 6);
  const x = (v: number) => 54 + (366 * v) / people.hi;
  const y = (v: number) => 292 - (252 * (v - rate.lo)) / (rate.hi - rate.lo);
  const own = rows[at];
  return (
    <>
      <svg
        className="dn-tall"
        viewBox="0 0 438 350"
        role="img"
        aria-label="Population and literacy in the seven provinces"
      >
        <text x="6" y="19">
          Literacy, ages 5+
        </text>
        {rate.ticks.map((t) => (
          <g key={t}>
            <line x1="54" x2="420" y1={y(t)} y2={y(t)} stroke={rule} />
            <text x="46" y={y(t) + 5} textAnchor="end">
              {t}%
            </text>
          </g>
        ))}
        {people.ticks.map((t) => (
          <text key={t} x={x(t)} y="315" textAnchor="middle">
            {t / 1e6}
          </text>
        ))}
        <text x="237" y="342" textAnchor="middle">
          Population in millions
        </text>
        {rows.map((r, i) => (
          <g key={r.place.id} onClick={() => setAt(i)}>
            <circle
              cx={x(r.value)}
              cy={y(r.place.values[0])}
              r="10"
              fill={i === at ? "#a85f00" : "#3f74ab"}
              stroke="white"
              strokeWidth="1.5"
            />
            <text
              x={x(r.value)}
              y={y(r.place.values[0]) + 4.5}
              textAnchor="middle"
              fontSize="13"
              fill="white"
            >
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
      <p className="dn-read" aria-live="polite">
        <b>{own.place.name}</b> {own.text} people, {own.place.values[0].toFixed(1)}%
        literacy.
      </p>
      <ProvinceKeys rows={rows} at={at} setAt={setAt} />
    </>
  );
}

const names = new Intl.Collator("en");

/** One rate across districts, shaded in equal steps with round edges. */
export function DistrictMap({
  rows,
  nepal,
  pick,
}: {
  /** Ranked, highest first. */
  rows: Peer[];
  nepal: number;
  pick: (p: Place) => void;
}) {
  const [id, setId] = useState(rows[0].place.id);
  const own = rows.find((r) => r.place.id === id) ?? rows[0];
  const { ticks } = niceAxis(rows.at(-1)!.value, rows[0].value, 5);
  const steps = ticks.length - 1;
  const shade = (i: number) =>
    readerRamp[Math.round((i * (readerRamp.length - 1)) / Math.max(1, steps - 1))];
  const step = (v: number) => {
    const at = ticks.findIndex((t, i) => i > 0 && v < t);
    return at < 0 ? steps - 1 : at - 1;
  };
  const shapes: Record<string, (typeof outlines)["bagmati/kathmandu"]> = outlines;
  const drawn = rows.map((r) => ({ ...r, shape: shapes[r.place.path] }));
  const chosen = drawn[rows.indexOf(own)];
  const left = Math.min(...drawn.map((r) => r.shape.x)) - 6;
  const top = Math.min(...drawn.map((r) => r.shape.y)) - 6;
  const width = Math.max(...drawn.map((r) => r.shape.r)) + 6 - left;
  const height = Math.max(...drawn.map((r) => r.shape.b)) + 6 - top;
  const gap = own.value - nepal;
  return (
    <div className="dn-shades">
      <svg
        viewBox={[left, top, width, height].join(" ")}
        role="img"
        aria-label={
          "Districts shaded by rate, from " +
          rows.at(-1)!.text +
          " in " +
          rows.at(-1)!.place.name +
          " to " +
          rows[0].text +
          " in " +
          rows[0].place.name
        }
      >
        {/* The chosen outline is drawn last, so no neighbour covers it. */}
        {drawn
          .filter((r) => r !== chosen)
          .concat(chosen)
          .map((r) => (
            <path
              key={r.place.id}
              d={r.shape.d}
              fill={shade(step(r.value))}
              vectorEffect="non-scaling-stroke"
              data-on={r === chosen}
              onClick={() => setId(r.place.id)}
            >
              <title>{r.place.name + " " + r.text}</title>
            </path>
          ))}
      </svg>
      <ul aria-hidden="true">
        {ticks.slice(0, -1).map((t, i) => (
          <li key={t} style={{ borderTopColor: shade(i) }}>
            {t}–{ticks[i + 1]}%
          </li>
        ))}
      </ul>
      <div>
        <select
          aria-label="District"
          value={own.place.id}
          onChange={(e) => setId(e.target.value)}
        >
          {[...rows]
            .sort((a, b) => names.compare(a.place.name, b.place.name))
            .map((r) => (
              <option key={r.place.id} value={r.place.id}>
                {r.place.name}
              </option>
            ))}
        </select>
        <span aria-live="polite">
          <b>{own.text}</b>{" "}
          {Math.abs(gap) < 0.05
            ? "same as Nepal"
            : signed(gap) + " percentage points against Nepal"}
        </span>
        <button type="button" onClick={() => pick(own.place)}>
          Open {own.place.name} →
        </button>
      </div>
    </div>
  );
}

export type YearParts = { year: string; text: string; parts: Part[] };
/** Yearly totals split into the same parts, with one part or year picked out. */
export function YearStacks({
  years,
  noun,
  format,
}: {
  years: YearParts[];
  noun: string;
  format: (n: number) => string;
}) {
  const [part, setPart] = useState(-1);
  const [shares, setShares] = useState(false);
  const max = Math.max(1, ...years.map((y) => total(y.parts)));
  const latest = years.at(-1)!;
  const sum = total(latest.parts);
  return (
    <>
      <div className="dn-tools" role="group" aria-label="Bars show">
        {["Amount", "Share"].map((name, i) => (
          <button
            type="button"
            key={name}
            aria-pressed={shares === Boolean(i)}
            onClick={() => setShares(Boolean(i))}
          >
            {name}
          </button>
        ))}
      </div>
      {years.map((y) => (
        <div className="dn-year" key={y.year}>
          <span>{y.year}</span>
          <b>{y.text}</b>
          <div aria-hidden="true">
            {y.parts.map((p, i) => (
              <i
                key={p.name}
                style={{
                  width: (100 * p.value) / (shares ? total(y.parts) || 1 : max) + "%",
                  background: hues[i],
                  opacity: part < 0 || part === i ? 1 : 0.18,
                }}
              />
            ))}
          </div>
        </div>
      ))}
      <p className="dn-read" role="status">
        {part < 0 ? (
          "Select a row to see its share in each year."
        ) : (
          <>
            <b>{latest.parts[part].name}</b>{" "}
            {years
              .map((y) => y.year + ": " + share(y.parts[part].value, total(y.parts)))
              .join(" · ")}
          </>
        )}
      </p>
      <small>
        {latest.year} · {noun}
      </small>
      {latest.parts.map((p, i) => (
        <button
          type="button"
          className="dn-party"
          key={p.name}
          aria-pressed={part === i}
          onClick={() => setPart(part === i ? -1 : i)}
        >
          <i style={{ background: hues[i], borderRadius: 0 }} />
          {p.name}
          <strong>{format(p.value)}</strong>
          <span>{share(p.value, sum)}</span>
        </button>
      ))}
    </>
  );
}

export type SexRow = { place: Place; women: number; men: number };
/** Two rates per place on one scale, so level and gap are both visible. */
export function SexRows({
  rows,
  own,
  pick,
}: {
  rows: SexRow[];
  own: Place;
  pick: (p: Place) => void;
}) {
  const values = rows.flatMap((r) => [r.women, r.men]);
  const axis = niceAxis(Math.min(...values), Math.max(...values), 6);
  const x = (v: number) => (100 * (v - axis.lo)) / (axis.hi - axis.lo || 1) + "%";
  return (
    <div className="dn-peers dn-sexes">
      <p>
        <span>
          <i style={{ background: "#148578" }} /> Women
        </span>
        <span>
          <i style={{ background: blue }} /> Men
        </span>
      </p>
      {rows.map((r) => (
        <button
          type="button"
          key={r.place.id}
          aria-current={r.place.id === own.id ? "true" : undefined}
          onClick={() => pick(r.place)}
        >
          <span>{r.place.name}</span>
          <strong>{Math.abs(r.men - r.women).toFixed(1)} points</strong>
          <span className="sr-only">
            Women {r.women.toFixed(1)}%, men {r.men.toFixed(1)}%
          </span>
          <span data-track aria-hidden="true">
            <i
              style={{
                left: x(Math.min(r.women, r.men)),
                width: `calc(${x(Math.max(r.women, r.men))} - ${x(Math.min(r.women, r.men))})`,
              }}
            />
            <b style={{ left: x(r.women), background: "#148578" }} />
            <b style={{ left: x(r.men), background: blue }} />
          </span>
        </button>
      ))}
      <div className="dn-between" aria-hidden="true">
        <span>{axis.lo}%</span>
        <span>{axis.hi}%</span>
      </div>
    </div>
  );
}

export type Line = { name: string; color: string; values: number[] };
/** A few series on one scale, each named at the end of its own line. */
export function Lines({ years, lines }: { years: string[]; lines: Line[] }) {
  const last = years.length - 1;
  const [at, setAt] = useState(last);
  const all = lines.flatMap((l) => l.values);
  const axis = niceAxis(Math.min(0, ...all), Math.max(...all), 6);
  const x = (i: number) => 52 + (258 * i) / (last || 1);
  const y = (v: number) => 196 - (172 * (v - axis.lo)) / (axis.hi - axis.lo || 1);
  // Names sit level with their lines, pushed apart where two would touch.
  const ends = lines
    .map((l) => ({ ...l, at: y(l.values[last]) }))
    .sort((a, b) => a.at - b.at);
  ends.forEach((e, i) => {
    if (i) e.at = Math.max(e.at, ends[i - 1].at + 20);
  });
  return (
    <>
      <svg
        viewBox="0 0 440 232"
        role="img"
        aria-label={
          lines.map((l) => l.name).join(", ") + ", " + years[0] + " to " + years[last]
        }
      >
        {axis.ticks.map((t) => (
          <g key={t}>
            <line
              x1="48"
              x2="314"
              y1={y(t)}
              y2={y(t)}
              stroke={t ? "#e8edf2" : "#b3c0cd"}
            />
            <text x="42" y={y(t) + 5} textAnchor="end">
              {t}%
            </text>
          </g>
        ))}
        <line x1={x(at)} x2={x(at)} y1="18" y2="196" stroke="#b3c0cd" />
        {lines.map((l) => (
          <g key={l.name}>
            <path
              d={"M" + l.values.map((v, i) => x(i) + " " + y(v)).join("L")}
              fill="none"
              stroke={l.color}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle
              cx={x(at)}
              cy={y(l.values[at])}
              r="5.5"
              fill={l.color}
              stroke="white"
              strokeWidth="2"
            />
          </g>
        ))}
        {ends.map((e) => (
          <text key={e.name} x="322" y={e.at + 5} fill={e.color}>
            {e.name}
          </text>
        ))}
        {[0, last].map((i) => (
          <text key={i} x={x(i)} y="222" textAnchor={i ? "end" : "start"}>
            {years[i]}
          </text>
        ))}
      </svg>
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
          {years[at]}
          <small>
            {lines.map((l) => l.name + " " + l.values[at].toFixed(2) + "%").join(" · ")}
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
    </>
  );
}

export function GrantPairs({
  rows,
  format,
}: {
  rows: { year: string; planned: number; actual: number | null }[];
  format: (n: number) => string;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.planned, r.actual ?? 0]));
  return (
    <div className="dn-pairs">
      <div>
        <span>Allocated</span>
        <span>Actual</span>
      </div>
      {rows.map((r) => (
        <div key={r.year}>
          <span>{r.year}</span>
          <div aria-hidden="true">
            <i style={{ width: (100 * r.planned) / max + "%" }} />
            {r.actual != null && <b style={{ width: (100 * r.actual) / max + "%" }} />}
          </div>
          <span>
            {format(r.planned)}
            <small>{r.actual == null ? "No actual reported" : format(r.actual)}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

export function SeatSquares({ rows }: { rows: Part[] }) {
  return (
    <div className="dn-squares">
      {rows.map((r) => (
        <div key={r.name}>
          <span>{r.name}</span>
          <strong>{r.value}</strong>
          <div aria-hidden="true">
            {Array.from({ length: r.value }, (_, i) => (
              <i key={i} style={{ background: r.color }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Two dated estimates on one scale, for a long change with one direction. */
export function Endpoints({ points }: { points: Point[] }) {
  const ends = [points[0], points.at(-1)!];
  const axis = niceAxis(0, Math.max(...ends.map((p) => p.value)), 6);
  const x = (v: number) => 24 + (392 * v) / axis.hi;
  const [a, b] = ends.map((p) => x(p.value));
  return (
    <svg
      viewBox="0 0 440 178"
      role="img"
      aria-label={ends.map((p) => when(p) + ": " + p.text).join(", ")}
    >
      <line
        x1={x(0)}
        x2={x(axis.hi)}
        y1="112"
        y2="112"
        stroke="#eef2f6"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <line
        x1={a}
        x2={b}
        y1="112"
        y2="112"
        stroke={pale}
        strokeWidth="9"
        strokeLinecap="round"
      />
      {ends.map((p, i) => (
        <g key={p.year}>
          <text x={x(p.value)} y="28" textAnchor="middle">
            {p.year}
          </text>
          <text x={x(p.value)} y="58" textAnchor="middle" fontSize="20" fill={blue}>
            {one.format(p.value)}
          </text>
          <line
            x1={x(p.value)}
            x2={x(p.value)}
            y1="70"
            y2="110"
            stroke={muted}
            strokeDasharray="3 3"
          />
          <circle
            cx={x(p.value)}
            cy="112"
            r="10"
            fill={i ? gold : "white"}
            stroke={i ? "white" : blue}
            strokeWidth="2"
          />
        </g>
      ))}
      <text x={(a + b) / 2} y="98" textAnchor="middle" fill={blue} fontWeight="600">
        {signed(Number(one.format(ends[1].value)) - Number(one.format(ends[0].value)))}
      </text>
      {axis.ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1="136" y2="146" stroke={muted} />
          <text x={x(t)} y="168" textAnchor="middle">
            {t}
          </text>
        </g>
      ))}
    </svg>
  );
}
