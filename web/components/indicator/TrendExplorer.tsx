"use client";

import { useState } from "react";
import { rangeStarts } from "@/lib/chart-scale";
import type { Unit } from "@/lib/types";
import {
  baseline,
  changeCell,
  changeHeading,
  exactValue,
  movement,
  tenYearBase,
} from "@/lib/findings";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Columns } from "@/components/prototype/Columns";
import { LineCard } from "@/components/prototype/LineCard";
import { ShareChart } from "./ShareChart";

export function TrendExplorer({
  id,
  title,
  unit,
  history,
  accent,
  sourceLine,
  status,
  about,
}: {
  id: string;
  title: string;
  unit?: Unit;
  history: { year: number; value: number }[];
  accent: string;
  sourceLine: string;
  status: string;
  about: string;
}) {
  const [since, setSince] = useState(history[0].year);
  const last = history[history.length - 1];
  const starts = rangeStarts(history);
  const points = history.filter((p) => p.year >= since);
  const gaps = points.some((p, i) => i > 0 && p.year > points[i - 1].year + 1);
  const base = since === history[0].year ? tenYearBase(points)! : points[0];
  const earlier = baseline(base, last, unit);
  const mobile = id === "mobile_subscriptions_per100";
  const change = movement(base.value, last.value, unit);
  const mean = points.reduce((sum, p) => sum + p.value, 0) / points.length;
  const finding =
    id === "cpi_inflation_annual"
      ? `Annual inflation averaged ${mean.toFixed(1)}% over ${
          points.length
        } published years, from ${since} to ${last.year}.`
      : mobile
        ? `${base.value.toFixed(1)} in ${base.year}. One person can have several active SIMs.`
        : earlier
          ? `From ${earlier}.`
          : `${change.charAt(0).toUpperCase() + change.slice(1)} from ${exactValue(
              base.value,
              unit,
            )} in ${base.year}.`;
  return (
    <>
      <ChartFrame
        title={
          mobile
            ? `${last.value.toFixed(1)} subscriptions per 100 people in ${last.year}`
            : `${exactValue(last.value, unit)} in ${last.year}`
        }
        finding={<span aria-live="polite">{finding}</span>}
        accent={accent}
        source={sourceLine}
        status={
          id === "cpi_inflation_annual"
            ? "Calendar year"
            : status === "estimate"
              ? "Estimate"
              : "Annual series"
        }
        about={
          id === "cpi_inflation_annual" ? (
            <>
              {about} This World Bank series covers calendar years. Nepal Rastra Bank
              reports fiscal years separately, from mid-July to mid-July. For 2017–2025,
              we use earlier World Bank figures when the latest release omits a year.
            </>
          ) : (
            about
          )
        }
        controls={
          starts.length > 1 && (
            <div className="view-choice" role="group" aria-label="Years shown">
              {starts.map((start, i) => (
                <button
                  type="button"
                  key={start}
                  aria-pressed={since === start}
                  onClick={() => setSince(start)}
                >
                  {i ? "Since " + start : "All years"}
                </button>
              ))}
            </div>
          )
        }
        table={
          <KitTable
            caption={title}
            columns={[
              { label: "Year" },
              { label: title, numeric: true },
              { label: changeHeading(unit), numeric: true },
            ]}
            rows={points
              .map((p, i) => ({
                key: String(p.year),
                cells: [
                  p.year,
                  exactValue(p.value, unit),
                  changeCell(points[i - 1], p, unit),
                ],
              }))
              .reverse()}
          />
        }
      >
        {gaps && (
          <p className="axis-label">Gaps mark years without a published value.</p>
        )}
        <p className="axis-label">
          {unit?.name_en} · {points[0].year}–{last.year}
        </p>
        {id === "cpi_inflation_annual" ? (
          <Columns
            key={since}
            points={points}
            unit={unit}
            label={title}
            color={accent}
            height={260}
          />
        ) : (
          <LineCard
            indicatorId={id}
            key={since}
            points={points}
            unit={unit}
            label={title}
            color={accent}
            height={260}
          />
        )}
      </ChartFrame>
      <p className="chart-guide">
        Tap or point to a year to see its value. You can also use the arrow keys.
      </p>
      <ShareChart />
    </>
  );
}
