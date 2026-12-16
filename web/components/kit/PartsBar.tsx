"use client";

import type { Part } from "@/lib/census";

/*
  Part to whole, as one bar to 100%: the census household and person tables.

  Ordered darkest first in the topic's ramp, so the largest or lowest-ordered
  part carries the most ink. At most four parts, because the ramp has five
  steps and the lightest is too close to the page to read as a segment. The
  legend carries every share as text, so the colour is never the only channel.

  A client component although it holds no state: a local page draws eight of
  these, and rendered on the server each one was written into the page twice,
  once as HTML and once as the element tree React hydrates from. As a client
  component only its props travel the second time.
*/
export function PartsBar({
  parts,
  total,
  ramp,
  label,
}: {
  parts: Part[];
  total: number;
  /** Five steps, lightest first, from topicRamp(). */
  ramp: string[];
  /** The bar's accessible name: what the parts are parts of. */
  label: string;
}) {
  if (!parts.length || total <= 0) return null;
  const tone = (i: number) => ramp[Math.max(4 - i, 1)];
  const share = (v: number) => `${((v / total) * 100).toFixed(1)}%`;
  return (
    <div>
      <div
        className="flex h-6 overflow-hidden"
        role="img"
        aria-label={`${label}: ${parts.map((p) => `${p.label} ${share(p.value)}`).join(", ")}`}
      >
        {parts.map((p, i) => (
          <div
            key={p.label}
            className="h-full"
            style={{
              width: `${((p.value / total) * 100).toFixed(2)}%`,
              minWidth: p.value > 0 ? 2 : 0,
              background: tone(i),
            }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5" aria-hidden="true">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1.5 text-[12px]">
            <span className="h-2.5 w-2.5 shrink-0" style={{ background: tone(i) }} />
            <span className="text-ink-soft">{p.label}</span>
            <span className="text-ink tabular font-medium">{share(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
