"use client";

import { number, type Place } from "@/lib/place-stories";
import { blue, land, signed } from "./time";

export type Part = { name: string; value: number; color?: string };
/** Different groups, never a ranking. Neighbours stay apart without full colour
 *  vision (npm run palette), and every use prints the names. */
export const hues = [
  "#205c9f",
  "#cc7a0a",
  "#2d9a7f",
  "#8f7db3",
  "#864427",
  "#37525c",
  "#5a97c4",
  "#7d7a35",
  "#8a919e",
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
  years,
}: {
  rows: { label: string; value: number; text: string }[];
  max: number;
  /** Two dates of one figure, so what was added since can be marked. */
  years?: boolean;
}) {
  return (
    <div className="dn-periods">
      {rows.map((r, i) => (
        <div className="dn-bar" key={r.label}>
          <span>{r.label}</span>
          <div>
            <i
              style={
                {
                  width: (100 * r.value) / (max || 1) + "%",
                  // Where the earlier figure ended, so the rest reads as the gain.
                  "--was":
                    i && years ? (100 * rows[0].value) / (r.value || 1) + "%" : "100%",
                } as React.CSSProperties
              }
            />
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

/** A count as part of a larger one, drawn at its true share of the bar. */
export function ShareBar({
  value,
  whole,
  children,
}: {
  value: number;
  whole: number;
  children: React.ReactNode;
}) {
  const fraction = whole ? value / whole : 0;
  return (
    <div className="dn-portion">
      <strong>{(100 * fraction).toFixed(fraction < 0.01 ? 2 : 1)}%</strong>
      <div aria-hidden="true">
        <i style={{ width: 100 * fraction + "%" }} />
      </div>
      <p>
        <b>{number.format(value)}</b> of {number.format(whole)}. {children}
      </p>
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
