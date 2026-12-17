"use client";

import { useMemo, useState } from "react";
import { ScrollHint } from "@/components/kit/ScrollHint";

export type DatasetRow = {
  id: string;
  title: string;
  publisher: string;
  licence: string;
  vintage: string;
  /** "Nepal", "To district", "To local government", "All levels". */
  coverage: string;
  coverageRank: number;
  indicators: number;
  topics: { id: string; name: string }[];
  retrieved: string;
  url: string;
};

type Key = "title" | "publisher" | "licence" | "vintage" | "coverage" | "indicators";

const COLUMNS: { key: Key; label: string; numeric?: boolean }[] = [
  { key: "title", label: "Dataset" },
  { key: "publisher", label: "Published by" },
  { key: "licence", label: "Licence" },
  { key: "vintage", label: "Vintage" },
  { key: "coverage", label: "Coverage" },
  { key: "indicators", label: "Indicators", numeric: true },
];

/**
 * Every source dataset as one sortable, filterable table. No cards.
 *
 * Sorting is by real buttons in the column headers with aria-sort, so a
 * screen reader hears the order. The full table is in the HTML before any
 * script runs; filtering only hides rows.
 */
export function DatasetTable({
  rows,
  topics,
}: {
  rows: DatasetRow[];
  topics: { id: string; name: string }[];
}) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({
    key: "title",
    dir: 1,
  });
  const [topic, setTopic] = useState("all");
  const [level, setLevel] = useState("all");

  const levels = useMemo(
    () =>
      [...new Map(rows.map((r) => [r.coverage, r.coverageRank])).entries()].sort(
        (a, b) => a[1] - b[1],
      ),
    [rows],
  );

  const shown = useMemo(() => {
    const keep = rows.filter(
      (r) =>
        (topic === "all" || r.topics.some((t) => t.id === topic)) &&
        (level === "all" || r.coverage === level),
    );
    const val = (r: DatasetRow) =>
      sort.key === "coverage" ? r.coverageRank : (r[sort.key] as string | number);
    return [...keep].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (
        (typeof x === "number"
          ? x - (y as number)
          : String(x).localeCompare(String(y))) * sort.dir
      );
    });
  }, [rows, topic, level, sort]);

  const select =
    "border-line text-ink rounded-[3px] border bg-transparent px-2 py-1 text-[13px]";

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3 text-[13px]">
        <label className="text-ink-faint flex items-center gap-2">
          Topic
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className={select}
          >
            <option value="all">All topics</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-ink-faint flex items-center gap-2">
          Coverage
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className={select}
          >
            <option value="all">Any level</option>
            {levels.map(([l]) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <p className="text-ink-faint m-0" aria-live="polite">
          {shown.length} of {rows.length} datasets
        </p>
      </div>

      <ScrollHint>
        <table className="w-full min-w-[52rem] text-[13px]">
          <caption className="sr-only">
            Source datasets, with publisher, licence, vintage, geographic coverage and
            the number of indicators drawn from each
          </caption>
          <thead>
            <tr className="border-ink border-b">
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={
                    sort.key === c.key
                      ? sort.dir === 1
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className={`py-2 pr-4 font-normal ${c.numeric ? "text-right" : "text-left"}`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort((s) =>
                        s.key === c.key
                          ? { key: c.key, dir: s.dir === 1 ? -1 : 1 }
                          : { key: c.key, dir: 1 },
                      )
                    }
                    className={`inline-flex items-center gap-1 ${sort.key === c.key ? "text-ink" : "text-ink-faint hover:text-ink"}`}
                  >
                    {c.label}
                    <span aria-hidden className="text-[10px]">
                      {sort.key === c.key ? (sort.dir === 1 ? "▲" : "▼") : ""}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-line border-b align-top">
                <td className="py-3 pr-4">
                  <a href={`#${r.id}`} className="text-ink font-medium">
                    {r.title}
                  </a>
                  {r.topics.length > 0 && (
                    <span className="text-ink-faint mt-0.5 block text-[12px]">
                      {r.topics.map((t) => t.name).join(", ")}
                    </span>
                  )}
                </td>
                <td className="text-ink-soft py-3 pr-4">{r.publisher}</td>
                <td className="text-ink-soft py-3 pr-4">{r.licence}</td>
                <td className="text-ink-soft tabular py-3 pr-4">{r.vintage}</td>
                <td className="text-ink-soft py-3 pr-4">{r.coverage}</td>
                <td className="text-ink tabular py-3 text-right">
                  {r.indicators || "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollHint>
    </div>
  );
}
