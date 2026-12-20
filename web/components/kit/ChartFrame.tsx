"use client";

import { useId, useState } from "react";
import { phrase } from "@/lib/phrases";
import { ScrollHint } from "@/components/kit/ScrollHint";

/**
 * The frame every chart on the site sits in.
 *
 * Title names the measure; the line under it states the finding. Chart and
 * Table are tabs in the header rather than a disclosure at the foot, so the
 * exact numbers are one click from the top of the figure. The footer carries
 * the source and the status (census count, projection, estimate), and
 * definitions live behind "About this data" instead of in the page body.
 *
 * There is no per-chart download button. Each chart used to carry one, and
 * its rows rode along in every page's payload to make the file. A chart now
 * carries one link, "Get data", to its selection on the Datasets page, where
 * the CSV sits with its publisher, licence and caveats; the file is built
 * once, at build time, and no chart's rows are sent twice.
 */
export function ChartFrame({
  title,
  finding,
  accent,
  source,
  status,
  about,
  table,
  getData,
  children,
  controls,
}: {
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
  /** The chart's selection in the catalogue, from getDataFor(). `scope`
   *  says when the file holds more than the chart draws. */
  getData?: { href: string; scope?: string } | null;
  children: React.ReactNode;
  controls?: React.ReactNode;
}) {
  const [tab, setTab] = useState<"chart" | "table">("chart");
  const id = useId().replace(/:/g, "");

  const tabs = [
    { key: "chart" as const, label: "Chart" },
    ...(table ? [{ key: "table" as const, label: "Table" }] : []),
  ];

  /*
    The frame's chrome is styled by named classes (.cf-* in globals.css), not
    utilities: a place page draws up to a dozen frames, and the same utility
    strings on each title, tab and footer added up to several kilobytes of
    every page.
  */
  return (
    // min-w-0: as a grid or flex item the figure must shrink to its track,
    // or a wide table in its Table tab widens the page instead of scrolling
    // inside the hint.
    <figure className="m-0 min-w-0" aria-labelledby={`${id}-title`}>
      <div className="cf-head">
        <div className="min-w-0 flex-1 basis-72">
          {accent && (
            <span
              aria-hidden
              className="mb-3 block h-[3px] w-8"
              style={{ background: accent }}
            />
          )}
          <h3 id={`${id}-title`} className="cf-title">
            {title}
          </h3>
          {finding && <p className="cf-finding">{finding}</p>}
        </div>

        {tabs.length > 1 && (
          <div className="flex shrink-0 items-center gap-5 text-[13px]">
            {tabs.length > 1 && (
              <div
                role="tablist"
                aria-label={phrase.chartViews(title)}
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
                      className={on ? "cf-tab cf-tab-on" : "cf-tab"}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {controls}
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
          className="mt-5"
        >
          {/*
            Rendered when the tab is chosen, not before. A hidden panel was
            still a full table in the HTML -- nine of them on a place page,
            about 25 KB -- that nobody could see or reach until they chose the
            tab, which needs JavaScript anyway. KitTable is a client
            component, so its rows are already in the page's payload; this
            only stops them being printed twice.

            The scroller is a ScrollHint, so a table wider than a phone fades
            at its clipped edge instead of just stopping. The label makes the
            region focusable: most of these tables are plain text with
            nothing to tab to, so arrow keys could not reach the capped rows.
          */}
          {tab === "table" && (
            <ScrollHint
              className="max-h-[28rem] overflow-y-auto"
              label={`${title}: data table`}
            >
              {table}
            </ScrollHint>
          )}
        </div>
      )}

      <div className="cf-foot">
        <span>
          {"Source"}: {source}
          {status && <span className="text-ink-soft"> · {status}</span>}
        </span>
        {(getData || about) && (
          <div className="flex flex-wrap items-baseline gap-x-5">
            {getData && (
              <a href={getData.href} className="cf-getdata">
                {"Get data"}
                {getData.scope && (
                  <span className="text-ink-faint"> ({getData.scope})</span>
                )}
              </a>
            )}
            {about && (
              <details className="group">
                <summary className="hover:text-ink cursor-pointer list-none">
                  {"About this data"}{" "}
                  <span
                    aria-hidden
                    className="inline-block transition-transform group-open:rotate-90"
                  >
                    ›
                  </span>
                </summary>
                <div className="cf-about">{about}</div>
              </details>
            )}
          </div>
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
  minWidth = "",
}: {
  caption: React.ReactNode;
  columns: { label: string; numeric?: boolean }[];
  rows: { key: string; cells: React.ReactNode[] }[];
  /** Row key to set in bold, normally the page's own place. */
  highlight?: string;
  /**
   * A min-w-* class for a table with enough columns that a phone would
   * otherwise compress every cell into wrapped fragments. The wrapper must
   * scroll (ScrollHint does) for this to do anything but overflow.
   */
  minWidth?: string;
}) {
  return (
    <table className={`w-full text-[13px] ${minWidth}`}>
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
