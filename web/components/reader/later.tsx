"use client";

import { useState } from "react";
import outlines from "@/lib/atlas/districts.json";
import { niceAxis } from "@/lib/chart-scale";
import { number, type Place, type Point } from "@/lib/place-stories";
import { readerRamp } from "../kit/topic";
import { hues, share, total, type Part, type Peer } from "./parts";
import { accent, blue, land, muted, one, rule, signed, when } from "./time";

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
}: {
  rows: Peer[];
  at: number;
  setAt: (i: number) => void;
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
          <b>{i + 1}</b>
          {r.place.name}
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
          const fill = i === at ? land : "#e3edf6";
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
          return (
            <g key={r.place.id} onClick={() => setAt(i)}>
              <circle
                cx={cx}
                cy={cy}
                r={46 * Math.sqrt(r.value / max)}
                fill={i === at ? accent : blue}
                stroke="white"
                strokeWidth="2"
              />
              <text x={cx} y={cy + 8} textAnchor="middle" fontSize="24" fill="white">
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="dn-read" aria-live="polite">
        <b>{own.place.name}</b> {own.text} people, {share(own.value, whole)} of Nepal.
      </p>
      <ProvinceKeys rows={rows} at={at} setAt={setAt} />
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
              fill={i === at ? accent : blue}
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
          {Math.abs(gap) < 0.05 ? "same as Nepal" : signed(gap) + " pp against Nepal"}
        </span>
        <button type="button" onClick={() => pick(own.place)}>
          Open {own.place.name} →
        </button>
      </div>
    </div>
  );
}

const home = "M1 13L15 1L29 13V30H18V19H12V30H1Z";
/** Choose a round number of households per symbol that keeps 50 or fewer. */
export function homeUnit(count: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, count)));
  return (
    [0.1, 0.2, 0.5, 1].map((n) => n * power).find((n) => n >= 1 && count / n <= 50) ??
    power
  );
}
export function Homes({ count }: { count: number }) {
  const unit = homeUnit(count);
  const n = count / unit;
  return (
    <>
      <svg
        className="dn-homes"
        viewBox={"0 0 370 " + (Math.ceil(n / 10) * 37 + 4)}
        role="img"
        aria-label={
          number.format(count) + " households, one symbol for " + number.format(unit)
        }
      >
        {Array.from({ length: Math.ceil(n) }, (_, i) => {
          const part = Math.min(1, n - i);
          return (
            <g
              key={i}
              transform={`translate(${(i % 10) * 37 + 5} ${Math.floor(i / 10) * 37 + 4})`}
            >
              <path d={home} fill={part < 1 ? "#d5e1ec" : blue} />
              {part < 1 && (
                <>
                  <clipPath id="dn-last-home">
                    <rect width={1 + 28 * part} height="32" />
                  </clipPath>
                  <path d={home} fill={blue} clipPath="url(#dn-last-home)" />
                </>
              )}
            </g>
          );
        })}
      </svg>
      <p className="dn-read">
        One full symbol is <b>{number.format(unit)}</b> households.
        {n % 1 > 0 && " The last symbol is partly filled."}
      </p>
    </>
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
  const max = Math.max(1, ...years.map((y) => total(y.parts)));
  const latest = years.at(-1)!;
  const sum = total(latest.parts);
  return (
    <>
      {years.map((y) => (
        <div className="dn-year" key={y.year}>
          <span>{y.year}</span>
          <b>{y.text}</b>
          <div aria-hidden="true">
            {y.parts.map((p, i) => (
              <i
                key={p.name}
                style={{
                  width: (100 * p.value) / max + "%",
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
      <line x1={x(0)} x2={x(axis.hi)} y1="112" y2="112" stroke={rule} strokeWidth="9" />
      <line x1={a} x2={b} y1="112" y2="112" stroke="#148578" strokeWidth="9" />
      {ends.map((p, i) => (
        <g key={p.year}>
          <text x={x(p.value)} y="28" textAnchor="middle">
            {p.year}
          </text>
          <text
            x={x(p.value)}
            y="58"
            textAnchor="middle"
            fontSize="20"
            fill={i ? accent : blue}
          >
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
            fill={i ? accent : blue}
            stroke="white"
            strokeWidth="2"
          />
        </g>
      ))}
      <text x={(a + b) / 2} y="98" textAnchor="middle" fill="#0d6b60">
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

/** A flow set against GDP. The arc is a benchmark, never a part of a whole. */
export function BenchmarkArc({
  value,
  perHundred,
}: {
  value: number;
  perHundred: boolean;
}) {
  const point = (t: number, r: number) =>
    [
      215 - r * Math.cos((Math.PI * t) / 100),
      206 - r * Math.sin((Math.PI * t) / 100),
    ].join(" ");
  const arc = (t: number, stroke: string) => (
    <path
      d={"M45 206A170 170 0 0 1 " + point(t, 170)}
      stroke={stroke}
      strokeWidth="27"
      fill="none"
    />
  );
  const text = perHundred ? "NPR " + value.toFixed(2) : value.toFixed(1) + "%";
  return (
    <svg
      viewBox="0 0 430 245"
      role="img"
      aria-label={text + (perHundred ? " per NPR 100 of GDP" : " relative to GDP")}
    >
      {arc(100, rule)}
      {arc(Math.min(100, value), blue)}
      {Array.from({ length: 51 }, (_, i) => (
        <path
          key={i}
          d={"M" + point(i * 2, 188) + "L" + point(i * 2, i % 5 ? 193 : 199)}
          stroke={muted}
        />
      ))}
      <text x="215" y="156" textAnchor="middle" fontSize="34" fill={blue}>
        {text}
      </text>
      <text x="215" y="184" textAnchor="middle">
        {perHundred ? "per NPR 100 of GDP" : "relative to GDP"}
      </text>
      <text x="45" y="238" textAnchor="middle">
        0
      </text>
      <text x="385" y="238" textAnchor="middle">
        {perHundred ? "NPR 100" : "100%"}
      </text>
    </svg>
  );
}
