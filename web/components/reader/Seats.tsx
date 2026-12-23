"use client";

import { useState } from "react";
import type { Distribution } from "@/lib/data";

export const colors: Record<string, string> = {
  party_2528: "#195898",
  party_2583: "#14814e",
  party_2598: "#edbf23",
  party_2557: "#c32e42",
  party_2501: "#78458e",
  party_2604: "#ab580d",
};

export function Seats({
  e,
  table,
}: {
  e: Pick<Distribution, "members">;
  table?: boolean;
}) {
  const [party, setParty] = useState("");
  const seats = e.members.flatMap((m) => Array.from({ length: m.value }, () => m));
  const picked = e.members.find((m) => m.memberId === party);
  if (table)
    return (
      <table>
        <thead>
          <tr>
            <th>Party</th>
            <th>Seats</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          {e.members.map((m) => (
            <tr key={m.memberId}>
              <th>{m.name}</th>
              <td>{m.value}</td>
              <td>{((100 * m.value) / seats.length).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  // Distribute each party across concentric arcs in angular order.
  const dots = [21, 24, 27, 29, 31, 33]
    .flatMap((n, j) =>
      Array.from({ length: n }, (_, k) => ({
        angle: Math.PI * (1 - (k + 0.5) / n),
        r: 115 + j * 23,
      })),
    )
    .sort((a, b) => b.angle - a.angle);
  return (
    <>
      {dots.length === seats.length && (
        <svg
          viewBox="0 0 500 260"
          aria-label="One dot per directly elected seat"
          role="img"
        >
          {seats.map((m, i) => (
            <circle
              key={i}
              cx={250 + dots[i].r * Math.cos(dots[i].angle)}
              cy={249 - dots[i].r * Math.sin(dots[i].angle)}
              r="7.8"
              fill={colors[m.memberId] ?? "#636f80"}
              opacity={!party || party === m.memberId ? 1 : 0.13}
            />
          ))}
          <text x="250" y="207" textAnchor="middle" fontSize="51">
            {picked?.value ?? seats.length}
          </text>
          <text x="250" y="234" textAnchor="middle">
            {picked
              ? ((100 * picked.value) / seats.length).toFixed(1) + "% of seats"
              : "direct seats"}
          </text>
        </svg>
      )}
      {e.members.map((m) => (
        <button
          className="dn-party"
          key={m.memberId}
          aria-pressed={party === m.memberId}
          onClick={() => setParty(party === m.memberId ? "" : m.memberId)}
        >
          <i style={{ background: colors[m.memberId] ?? "#636f80" }} />
          {m.name}
          <strong>{m.value}</strong>
          <span>{((100 * m.value) / seats.length).toFixed(1)}%</span>
        </button>
      ))}
    </>
  );
}
