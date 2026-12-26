"use client";

import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { formatNumber } from "@/lib/format";
import {
  PartList,
  pooled,
  share,
  StackRail,
  type Part,
} from "@/components/reader/parts";
import { Ribbon } from "@/components/reader/shapes";
import { ShareChart } from "./ShareChart";

/* Language and caste have well over a hundred categories. Past this many the
   chart keeps the largest and the table keeps them all. */
const MOST_BARS = 20;

/** What a national census count is made of, in the reader's own drawings. */
export function CategoryParts({
  rows,
  look,
  title,
  accent,
  total,
  source,
  year,
}: {
  /** Ranked, largest first. */
  rows: Part[];
  /** Facilities overlap, so they are never stacked into a whole. */
  look: "stack" | "ribbon" | "bars";
  title: string;
  accent: string;
  total: number;
  source: string;
  year: number;
}) {
  return (
    <>
      <ChartFrame
        title={`Nepal · ${year} census`}
        source={source}
        accent={accent}
        status={`${year} census`}
        finding={
          rows.length > MOST_BARS
            ? `The ${MOST_BARS} largest. The table lists all ${rows.length}.`
            : undefined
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
              key: r.name,
              cells: [r.name, formatNumber(r.value), share(r.value, total)],
            }))}
          />
        }
      >
        <div className="dn-chart">
          {look === "ribbon" && (
            <Ribbon rows={pooled(rows)} noun="people reported abroad" />
          )}
          {look === "stack" && <StackRail rows={rows} />}
          {look !== "ribbon" && (
            <PartList
              look={look === "stack" ? "keys" : "bars"}
              rows={rows.slice(0, MOST_BARS)}
              whole={total}
            />
          )}
        </div>
      </ChartFrame>
      <ShareChart />
    </>
  );
}
