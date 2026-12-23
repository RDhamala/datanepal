"use client";

import { useState } from "react";
import { number, type Place } from "@/lib/place-stories";
import { niceAxis } from "@/lib/chart-scale";
import { accent, blue, land, muted, rule, signed } from "./time";

export type Part = { name: string; value: number; color?: string };
export const hues = [
  "#205c9f",
  "#c73b4a",
  "#148578",
  "#d69732",
  "#827596",
  "#458eb8",
  "#5867a5",
  "#aa5c37",
  "#606d86",
];
export const share = (n: number, total: number) => {
  if (!total) return "—";
  const p = (100 * n) / total;
  return n && p < 0.1 ? "<0.1%" : p.toFixed(1) + "%";
};
export const total = (rows: Part[]) => rows.reduce((n, r) => n + r.value, 0);
export const ranked = (rows: Part[]) => [...rows].sort((a, b) => b.value - a.value);

/** Keep the largest groups and pool the others into one labelled remainder. */
export function pooled(rows: Part[], keep = 6) {
  const order = ranked(rows);
  if (order.length <= keep + 1) return order;
  return [
    ...order.slice(0, keep),
    { name: "Remaining groups", value: total(order.slice(keep)) },
  ];
}

/** Two censuses side by side, on a shared scale from zero. */
export function PeriodBars({
  rows,
  max,
}: {
  rows: { label: string; value: number; text: string }[];
  max: number;
}) {
  return (
    <div>
      {rows.map((r) => (
        <div className="dn-bar" key={r.label}>
          <span>{r.label}</span>
          <div>
            <i style={{ width: (100 * r.value) / (max || 1) + "%" }} />
          </div>
          <strong>{r.text}</strong>
        </div>
      ))}
    </div>
  );
}

export function PartList({
  rows,
  whole,
  look,
  format = number.format,
}: {
  rows: Part[];
  whole: number;
  look: "bars" | "dots" | "keys";
  format?: (n: number) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="dn-parts" data-look={look}>
      {rows.map((r, i) => (
        <li key={r.name}>
          <span>
            {look === "keys" && <i style={{ background: r.color ?? hues[i] }} />}
            {r.name}
          </span>
          <strong>{format(r.value)}</strong>
          <small>{share(r.value, whole)}</small>
          {look !== "keys" && (
            <div>
              <b style={{ width: (100 * r.value) / max + "%" }} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function StackRail({ rows }: { rows: Part[] }) {
  const sum = total(rows) || 1;
  return (
    <div className="dn-stack" aria-hidden="true">
      {rows.map((r, i) => (
        <i
          key={r.name}
          style={{
            width: (100 * r.value) / sum + "%",
            background: r.color ?? hues[i],
          }}
        />
      ))}
    </div>
  );
}

const row = 52;
/** Ribbon width is the count, and each ribbon ends level with its own label. */
export function Ribbon({ rows, noun }: { rows: Part[]; noun: string }) {
  const [at, setAt] = useState(0);
  const sum = total(rows);
  const height = rows.length * row;
  // No ribbon may be wider than the row it has to end level with.
  const largest = Math.max(...rows.map((r) => r.value)) / (sum || 1) || 1;
  const trunk = Math.min(112, height * 0.7, (row - 6) / largest);
  let start = (height - trunk) / 2;
  const active = rows[at];
  return (
    <>
      <div className="dn-ribbon">
        <svg
          viewBox={"0 0 156 " + height}
          style={{ height }}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {rows.map((r, i) => {
            const size = sum ? (trunk * r.value) / sum : 0;
            const from = start;
            const to = i * row + row / 2 - size / 2;
            start += size;
            return (
              <path
                key={r.name}
                onClick={() => setAt(i)}
                fill={i === at ? accent : i % 2 ? blue : "#148578"}
                opacity={i === at ? 1 : 0.68}
                d={`M0 ${from}C72 ${from} 70 ${to} 156 ${to}v${size}C70 ${to + size} 72 ${from + size} 0 ${from + size}Z`}
              />
            );
          })}
        </svg>
        <div>
          {rows.map((r, i) => (
            <button
              type="button"
              key={r.name}
              aria-pressed={i === at}
              onClick={() => setAt(i)}
            >
              <span>{r.name}</span>
              <strong>
                {number.format(r.value)}
                <small>{share(r.value, sum)}</small>
              </strong>
            </button>
          ))}
        </div>
      </div>
      <p className="dn-read" aria-live="polite">
        <b>{active.name}</b> {share(active.value, sum)} of {noun}.
      </p>
    </>
  );
}

export function ShareRing({
  value,
  whole,
  children,
}: {
  value: number;
  whole: number;
  children: React.ReactNode;
}) {
  const fraction = whole ? value / whole : 0;
  const text = (100 * fraction).toFixed(fraction < 0.01 ? 2 : 1) + "%";
  const around = 2 * Math.PI * 71;
  return (
    <div className="dn-ring">
      <svg viewBox="0 0 180 180" role="img" aria-label={text}>
        <circle cx="90" cy="90" r="71" fill="none" stroke={rule} strokeWidth="18" />
        <circle
          cx="90"
          cy="90"
          r="71"
          fill="none"
          stroke={blue}
          strokeWidth="18"
          strokeDasharray={fraction * around + " " + around}
          transform="rotate(-90 90 90)"
        />
        <text x="90" y="98" textAnchor="middle" fontSize="24" fill={blue}>
          {text}
        </text>
      </svg>
      <span>
        <b>{number.format(value)}</b> of {number.format(whole)}
        <br />
        {children}
      </span>
    </div>
  );
}

/** One whole split in two, such as people who can and cannot read. */
export function Division({ rows }: { rows: [Part, Part] }) {
  return (
    <>
      <StackRail rows={rows.map((r, i) => ({ ...r, color: i ? land : blue }))} />
      <PartList
        look="keys"
        whole={total(rows)}
        rows={rows.map((r, i) => ({ ...r, color: i ? land : blue }))}
      />
    </>
  );
}

/** Zero to 100 for large shares; small shares get a scale they can be read on. */
function rateTop(values: number[]) {
  const max = Math.max(...values);
  return [1, 2, 5, 10, 20, 50].find((n) => max <= n * 0.9) ?? 100;
}

export function LevelDots({
  rows,
  pick,
}: {
  rows: { place: Place; value: number }[];
  pick: (p: Place) => void;
}) {
  const top = rateTop(rows.map((r) => r.value));
  const nepal = rows.at(-1)!.value;
  const at = (v: number) => (100 * v) / top + "%";
  return (
    <div className="dn-chain">
      <div className="dn-between">
        <span>0%</span>
        <span>{top}%</span>
      </div>
      {rows.map(({ place, value }, i) => (
        <div key={place.id}>
          <div className="dn-between">
            {i ? (
              <button type="button" onClick={() => pick(place)}>
                {place.name}
              </button>
            ) : (
              <b>{place.name}</b>
            )}
            <strong>{value.toFixed(1)}%</strong>
          </div>
          <div data-track>
            <em style={{ left: at(nepal) }} />
            <i
              style={{
                left: at(Math.min(value, nepal)),
                width: at(Math.abs(value - nepal)),
              }}
            />
            <b style={{ left: at(value), background: i ? blue : accent }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export type Peer = { place: Place; value: number; text: string };
/** What a row needs when only its name is drawn, as on an indicator page. */
type Named = { place: Pick<Place, "id" | "name">; value: number; text: string };
export const rankOf = (rows: Peer[], value: number) =>
  1 + rows.filter((r) => r.value > value).length;
export function against(row: Peer, own: Peer, rate: boolean) {
  if (row.place.id === own.place.id) return "Reference";
  if (rate) return signed(row.value - own.value) + " pp";
  return own.value > 0
    ? signed((100 * (row.value - own.value)) / own.value) + "%"
    : "—";
}

/** Neighbouring ranks around the chosen place. The table holds every place. */
export function PeerRanks({
  rows,
  own,
  rate,
  pick,
}: {
  rows: Peer[];
  own: Peer;
  rate: boolean;
  pick: (p: Place) => void;
}) {
  const at = rows.findIndex((r) => r.place.id === own.place.id);
  const start = Math.max(0, Math.min(at - 3, rows.length - 7));
  const values = rows.map((r) => r.value);
  const top = rate ? rateTop(values) : Math.max(...values) || 1;
  return (
    <div className="dn-peers">
      {rows.slice(start, start + 7).map((r) => (
        <button
          type="button"
          key={r.place.id}
          aria-pressed={r === own}
          onClick={() => pick(r.place)}
        >
          <span>
            <small>{rankOf(rows, r.value)}</small>
            {r.place.name}
          </span>
          <strong>
            {r.text}
            <small>{against(r, own, rate)}</small>
          </strong>
          <span data-track aria-hidden="true">
            <em style={{ left: (100 * own.value) / top + "%" }} />
            <b style={{ left: (100 * r.value) / top + "%" }} />
          </span>
        </button>
      ))}
    </div>
  );
}

/** Province rates as distances from the national rate. */
export function Deviations({ rows, nepal }: { rows: Named[]; nepal: number }) {
  const [at, setAt] = useState(0);
  const values = [...rows.map((r) => r.value), nepal];
  const axis = niceAxis(Math.min(...values), Math.max(...values), 6);
  const x = (v: number) => (100 * (v - axis.lo)) / (axis.hi - axis.lo);
  const own = rows[at];
  const gap = own.value - nepal;
  return (
    <>
      <div className="dn-deviation">
        <div aria-hidden="true">
          <span />
          <div>
            {axis.ticks.map((t) => (
              <span key={t} style={{ left: x(t) + "%" }}>
                {t}
              </span>
            ))}
          </div>
          <small>Rate</small>
        </div>
        {rows.map((r, i) => {
          const color = r.value < nepal ? accent : blue;
          return (
            <button
              type="button"
              key={r.place.id}
              aria-pressed={i === at}
              onClick={() => setAt(i)}
            >
              <span>{r.place.name}</span>
              <div data-track>
                <em style={{ left: x(nepal) + "%" }} />
                <i
                  style={{
                    left: Math.min(x(nepal), x(r.value)) + "%",
                    width: Math.abs(x(r.value) - x(nepal)) + "%",
                    background: color,
                  }}
                />
                <b style={{ left: x(r.value) + "%", background: color }} />
              </div>
              <strong>{r.text}</strong>
            </button>
          );
        })}
      </div>
      <p className="dn-read" aria-live="polite">
        <b>{own.place.name}</b>{" "}
        {Math.abs(gap) < 0.05
          ? "Matches Nepal’s rate."
          : Math.abs(gap).toFixed(1) +
            " percentage points " +
            (gap > 0 ? "above" : "below") +
            " Nepal’s rate of " +
            nepal.toFixed(1) +
            "%."}
      </p>
    </>
  );
}

/** Women, everyone and men on one line, so the gap is the thing drawn. */
export function SexGap({
  women,
  all,
  men,
}: {
  women: number;
  all: number;
  men: number;
}) {
  const rows = [
    { name: "Women", value: women, color: "#148578" },
    { name: "All", value: all, color: "white" },
    { name: "Men", value: men, color: blue },
  ];
  const axis = niceAxis(
    Math.min(women, men) - 2,
    Math.min(100, Math.max(women, men) + 2),
    6,
  );
  const x = (v: number) => 40 + (360 * (v - axis.lo)) / (axis.hi - axis.lo);
  const low = Math.min(women, men);
  // Near-equal rates would print over one another; push the outer labels out.
  const spread = Math.max(0, 72 - Math.abs(x(men) - x(women)) / 2) / 2;
  return (
    <svg
      viewBox="0 0 440 176"
      role="img"
      aria-label={rows.map((r) => r.name + " " + r.value.toFixed(1) + "%").join(", ")}
    >
      <line x1={x(women)} x2={x(men)} y1="70" y2="70" stroke={land} strokeWidth="5" />
      {rows.map((r) => {
        const middle = r.name === "All";
        const shift = middle ? 0 : r.value === low ? -spread : spread;
        const at = Math.max(28, Math.min(412, x(r.value) + shift));
        return (
          <g key={r.name}>
            <circle
              cx={x(r.value)}
              cy="70"
              r={middle ? 7 : 9}
              fill={r.color}
              stroke={blue}
              strokeWidth="2"
            />
            <text x={at} y={middle ? 104 : 24} textAnchor="middle">
              {r.name}
            </text>
            <text
              x={at}
              y={middle ? 125 : 48}
              textAnchor="middle"
              fontSize="18"
              fill={blue}
            >
              {r.value.toFixed(1)}%
            </text>
          </g>
        );
      })}
      <line x1="40" x2="400" y1="142" y2="142" stroke={rule} />
      {axis.ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1="142" y2="148" stroke={muted} />
          <text x={x(t)} y="166" textAnchor="middle" fontSize="13">
            {t}%
          </text>
        </g>
      ))}
    </svg>
  );
}
