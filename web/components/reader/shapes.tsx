"use client";

import { useId, useState } from "react";
import { niceAxis } from "@/lib/chart-scale";
import { number, type Place, type Story } from "@/lib/place-stories";
import { against, rankOf, share, total, type Part, type Peer } from "./parts";
import { fallToRise } from "../kit/topic";
import { accent, blue, land, muted, pale, rule } from "./time";

/* Drawings behind a tab, kept out of the first load. Apart from later.tsx,
   which also carries the district outlines. */

const row = 52;
/** Ribbon width is the count, and each ribbon ends level with its own label. */
export function Ribbon({ rows, noun }: { rows: Part[]; noun: string }) {
  const [at, setAt] = useState(0);
  const flow = useId();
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
          <defs>
            {[pale, blue].map((c, i) => (
              <linearGradient key={c} id={flow + i}>
                <stop stopColor={blue} stopOpacity={i ? 1 : 0.55} />
                <stop offset="1" stopColor={c} stopOpacity={i ? 0.85 : 0.75} />
              </linearGradient>
            ))}
          </defs>
          {rows.map((r, i) => {
            const size = sum ? (trunk * r.value) / sum : 0;
            const from = start;
            const to = i * row + row / 2 - size / 2;
            start += size;
            return (
              <path
                key={r.name}
                onClick={() => setAt(i)}
                fill={`url(#${flow}${i === at ? 1 : 0})`}
                stroke="white"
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

/** What a row needs when only its name is drawn, as on an indicator page. */
type Named = { place: Pick<Place, "id" | "name">; value: number; text: string };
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
          const color = r.value < nepal ? fallToRise[0] : blue;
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
            " points " +
            (gap > 0 ? "above" : "below") +
            " Nepal’s rate of " +
            nepal.toFixed(1) +
            "%."}
      </p>
    </>
  );
}

/** Two censuses, with Nepal dashed beside the place. */
export function Slope({
  place,
  points,
  nepal,
}: {
  place: Place;
  points: Story["points"];
  nepal?: Story["points"];
}) {
  const lines = nepal ? [points, nepal] : [points];
  const values = lines.flat().map((p) => p.value);
  const low = Math.max(0, Math.floor((Math.min(...values) - 6) / 10) * 10);
  const high = Math.min(100, Math.ceil((Math.max(...values) + 6) / 10) * 10);
  const y = (v: number) => 186 - (152 * (v - low)) / (high - low);
  const x = [96, 368];
  return (
    <figure className="dn-literacy">
      <div>
        <span>{place.name}</span>
        {nepal && <span>Nepal</span>}
      </div>
      <svg
        viewBox="0 0 464 226"
        role="img"
        aria-label={
          place.name +
          (nepal ? " and Nepal" : "") +
          " literacy rates at the two censuses"
        }
      >
        {Array.from({ length: (high - low) / 10 + 1 }, (_, i) => low + i * 10).map(
          (t) => (
            <line
              key={t}
              x1="90"
              x2="374"
              y1={y(t)}
              y2={y(t)}
              stroke={rule}
              strokeDasharray="3 4"
            />
          ),
        )}
        {lines.map((line, i) => {
          const color = i ? muted : blue;
          return (
            <g key={i} fill={color} fontSize="17">
              <line
                x1={x[0]}
                x2={x[1]}
                y1={y(line[0].value)}
                y2={y(line[1].value)}
                stroke={color}
                strokeWidth={i ? 2 : 4}
                strokeDasharray={i ? "5 5" : undefined}
              />
              {line.map((p, j) => {
                const other = lines[1 - i]?.[j].value;
                const gap = other === undefined ? 99 : y(p.value) - y(other);
                const shift = gap === 0 ? i * 24 - 12 : Math.sign(gap) * 12;
                return (
                  <g key={p.year}>
                    <circle
                      cx={x[j]}
                      cy={y(p.value)}
                      r={i ? 5 : 7}
                      fill={i ? "white" : color}
                      stroke={color}
                      strokeWidth="2"
                    />
                    <text
                      x={x[j] + (j ? 14 : -14)}
                      y={y(p.value) + (Math.abs(gap) < 22 ? shift : 0) + 6}
                      textAnchor={j ? "start" : "end"}
                    >
                      {p.text}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {points.map((p, i) => (
          <text key={p.year} x={x[i]} y="218" textAnchor="middle">
            {p.year}
          </text>
        ))}
      </svg>
    </figure>
  );
}
