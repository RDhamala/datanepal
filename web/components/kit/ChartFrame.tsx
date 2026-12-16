"use client";

import { useId, useState } from "react";
import { say, t as tr, type Locale } from "@/lib/i18n";

export type CsvData = {
  /** File name without extension. */
  filename: string;
  header: string[];
  rows: (string | number | null)[][];
};

function toCsv({ header, rows }: CsvData): string {
  const cell = (v: string | number | null) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/**
 * The frame every chart on the site sits in.
 *
 * Title names the measure; the line under it states the finding. Chart and
 * Table are tabs in the header rather than a disclosure at the foot, so the
 * exact numbers are one click from the top of the figure. The footer carries
 * the source and the status (census count, projection, estimate), and
 * definitions live behind "About this data" instead of in the page body.
 *
 * The CSV is built in the browser from rows the page already holds at build
 * time, so it is exactly the rows in the chart and needs no request.
 */
export function ChartFrame({
  title,
  finding,
  accent,
  source,
  status,
  about,
  table,
  csv,
  children,
  locale = "en",
}: {
  locale?: Locale;
  title: string;
  /** One sentence, computed from the data. Omit rather than pad. */
  finding?: React.ReactNode;
  /** A CSS colour for the short bar above the title. */
  accent?: string;
  source: string;
  /** "Census count", "Projection", "Estimate". */
  status?: string;
  about?: React.ReactNode;
  table?: React.ReactNode;
  csv?: CsvData;
  children: React.ReactNode;
}) {
  const [tab, setTab] = useState<"chart" | "table">("chart");
  const id = useId().replace(/:/g, "");

  const download = () => {
    if (!csv) return;
    const url = URL.createObjectURL(
      new Blob([toCsv(csv)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${csv.filename}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const tabs = [
    { key: "chart" as const, label: tr(locale, "chart.chart") },
    ...(table ? [{ key: "table" as const, label: tr(locale, "chart.table") }] : []),
  ];

  return (
    <figure className="m-0" aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          {accent && (
            <span
              aria-hidden
              className="mb-3 block h-[3px] w-8"
              style={{ background: accent }}
            />
          )}
          <h3
            id={`${id}-title`}
            className="text-ink text-[17px] leading-snug font-semibold tracking-[-0.01em]"
          >
            {title}
          </h3>
          {finding && (
            <p className="text-ink-soft mt-1 max-w-prose text-[14px] leading-snug">
              {finding}
            </p>
          )}
        </div>

        {(tabs.length > 1 || csv) && (
          <div className="flex shrink-0 items-center gap-5 text-[13px]">
            {tabs.length > 1 && (
              <div
                role="tablist"
                aria-label={say(locale, "chartViews", title)}
                className="flex gap-4"
              >
                {tabs.map((t) => {
                  const on = tab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      id={`${id}-tab-${t.key}`}
                      aria-selected={on}
                      aria-controls={`${id}-panel-${t.key}`}
                      tabIndex={on ? 0 : -1}
                      onClick={() => setTab(t.key)}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                        e.preventDefault();
                        const next = tab === "chart" ? "table" : "chart";
                        setTab(next);
                        document.getElementById(`${id}-tab-${next}`)?.focus();
                      }}
                      className={`border-b-2 pb-0.5 transition-colors ${
                        on
                          ? "text-ink border-ink font-semibold"
                          : "text-ink-faint hover:text-ink border-transparent"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            )}
            {csv && (
              <button
                type="button"
                onClick={download}
                className="text-ink-faint hover:text-ink border-b-2 border-transparent pb-0.5"
                aria-label={say(locale, "downloadCsv", title)}
              >
                CSV ↓
              </button>
            )}
          </div>
        )}
      </div>

      <div
        role={tabs.length > 1 ? "tabpanel" : undefined}
        id={`${id}-panel-chart`}
        aria-labelledby={tabs.length > 1 ? `${id}-tab-chart` : undefined}
        hidden={tab !== "chart"}
        className="mt-5"
      >
        {children}
      </div>
      {table && (
        <div
          role="tabpanel"
          id={`${id}-panel-table`}
          aria-labelledby={`${id}-tab-table`}
          hidden={tab !== "table"}
          className="mt-5 max-h-[28rem] overflow-auto"
        >
          {/*
            Rendered when the tab is chosen, not before. A hidden panel was
            still a full table in the HTML -- nine of them on a place page,
            about 25 KB -- that nobody could see or reach until they chose the
            tab, which needs JavaScript anyway. KitTable is a client
            component, so its rows are already in the page's payload; this
            only stops them being printed twice.
          */}
          {tab === "table" && table}
        </div>
      )}

      <div className="border-line text-ink-faint mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t pt-2 text-[12px]">
        <span>
          {tr(locale, "label.source")}: {source}
          {status && <span className="text-ink-soft"> · {status}</span>}
        </span>
        {about && (
          <details className="group">
            <summary className="hover:text-ink cursor-pointer list-none">
              {tr(locale, "chart.about")}{" "}
              <span
                aria-hidden
                className="inline-block transition-transform group-open:rotate-90"
              >
                ›
              </span>
            </summary>
            <div className="text-ink-soft mt-2 max-w-prose text-[13px] leading-relaxed">
              {about}
            </div>
          </details>
        )}
      </div>
    </figure>
  );
}

/** A plain data table for the Table tab: right-aligned tabular figures. */
export function KitTable({
  caption,
  columns,
  rows,
  highlight,
}: {
  caption: React.ReactNode;
  columns: { label: string; numeric?: boolean }[];
  rows: { key: string; cells: React.ReactNode[] }[];
  /** Row key to set in bold, normally the page's own place. */
  highlight?: string;
}) {
  return (
    <table className="w-full text-[13px]">
      <caption className="sr-only">{caption}</caption>
      <thead className="bg-surface sticky top-0">
        <tr className="border-ink border-b">
          {columns.map((c) => (
            <th
              key={c.label}
              scope="col"
              className={`text-ink-faint px-2 py-1.5 text-[12px] font-medium ${
                c.numeric ? "text-right" : "text-left"
              }`}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.key}
            className={`border-line border-b last:border-0 ${
              r.key === highlight ? "text-ink font-semibold" : "text-ink-soft"
            }`}
          >
            {r.cells.map((c, i) => (
              <td
                key={i}
                className={`px-2 py-1 ${columns[i]?.numeric ? "tabular text-right" : ""}`}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
