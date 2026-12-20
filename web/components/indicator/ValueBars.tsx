"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/format";
import type { GetData } from "@/lib/exports";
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

export function CategoryBars({
  rows,
  title,
  accent,
  base,
  total,
  source,
  year,
  getData,
}: {
  rows: (GraphicRow & { count: number })[];
  title: string;
  accent: string;
  base: string;
  total: number;
  source: string;
  year: number;
  getData: GetData | null;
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
        getData={getData}
        status={`${year} census`}
        finding={
          <span aria-live="polite">
            {top.label} is the largest category ({top.text}).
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
        <ValueBars rows={bars} accent={accent} ceiling={counts ? total : 100} />
      </ChartFrame>
      <ShareChart
        key={String(counts)}
        rows={bars}
        title={title}
        source={`${source} · Nepal, ${year} census · ${formatNumber(total)} ${base}`}
        ceiling={counts ? total : 100}
      />
    </>
  );
}
