import { useState } from "react";
import { number, type Place } from "@/lib/place-stories";
import outlines from "@/lib/atlas/districts.json";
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
export function Deviations({ rows, nepal }: { rows: Peer[]; nepal: number }) {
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
