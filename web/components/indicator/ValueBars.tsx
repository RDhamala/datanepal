"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/format";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { ShareChart, type GraphicRow } from "./ShareChart";

export function ValueBars({
  rows,
  accent,
  ceiling,
}: {
  rows: GraphicRow[];
  accent: string;
  ceiling?: number;
}) {
  const max = ceiling ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="value-bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span>{r.label}</span>
          <strong>{r.text}</strong>
          <div aria-hidden="true">
            <span style={{ width: (100 * r.value) / max + "%", background: accent }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/* Language and caste have well over a hundred categories. Past this many the
   chart keeps the largest and the table keeps them all. */
const MOST_BARS = 20;

export function CategoryBars({
  rows,
  title,
  accent,
  total,
  source,
  year,
}: {
  rows: (GraphicRow & { count: number })[];
  title: string;
  accent: string;
  total: number;
  source: string;
  year: number;
}) {
  const [counts, setCounts] = useState(false);
  const bars = counts
    ? rows.map((r) => ({ label: r.label, value: r.count, text: formatNumber(r.count) }))
    : rows;
  const top = bars[0];
  return (
    <>
      <ChartFrame
        title={`Nepal · ${year} census`}
        source={source}
        accent={accent}
        status={`${year} census`}
        finding={
          <span aria-live="polite">
            {top.label} is the largest category ({top.text}).
            {bars.length > MOST_BARS &&
              ` The ${MOST_BARS} largest are shown. The table lists all ${bars.length}.`}
          </span>
        }
        controls={
          <div className="view-choice" role="group" aria-label="Measure shown in bars">
            <button
              type="button"
              aria-pressed={!counts}
              onClick={() => setCounts(false)}
            >
              Percentage
            </button>
            <button type="button" aria-pressed={counts} onClick={() => setCounts(true)}>
              Count
            </button>
          </div>
        }
        table={
          <KitTable
            caption={title}
            columns={[
              { label: "Category" },
              { label: "Count", numeric: true },
              { label: "Share", numeric: true },
            ]}
            rows={rows.map((r) => ({
              key: r.label,
              cells: [r.label, formatNumber(r.count), r.text],
            }))}
          />
        }
      >
        <ValueBars
          rows={bars.slice(0, MOST_BARS)}
          accent={accent}
          ceiling={counts ? total : 100}
        />
      </ChartFrame>
      <ShareChart />
    </>
  );
}
