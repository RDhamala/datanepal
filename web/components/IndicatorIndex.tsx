"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/kit/Link";
import { Spark } from "@/components/prototype/Spark";
import { readerBlue } from "@/components/kit/topic";

/*
  One index, with topic as a filter rather than a destination.

  /topics/ and /indicators/ listed the same ten topics with the same
  indicators and the same headline values, and held two of six nav slots
  between them. There was no question one answered that the other did not:
  /indicators/ added the unit, the definition and the geographic depth,
  /topics/ added an observation count. A reader who found one had no reason to
  look for the other, and a reader who found both had to work out which was
  canonical.

  So topic becomes a grouping inside this page. The topic *pages* stay --
  /topics/health/ is a hub with charts and a ranking, every place page links
  to one, and they are good landing pages for search. It is the topic *index*
  that was the duplicate, and it now redirects here.

  Coverage is the second filter and the one readers actually arrive with.
  Five of 36 measures go below the national level; the other 31 stop at Nepal.
  "Does this exist for my district" was answerable only by clicking through,
  which is the question this page most owed an answer to.
*/

export type IndicatorRow = {
  id: string;
  slug: string;
  name: string;
  nameNe: string | null;
  definition: string | null;
  unitName: string | null;
  additive: boolean;
  publisher: string | null;
  topicId: string;
  /** Reader-facing depth: "National", "To district", "To local government". */
  coverageLabel: string;
  /** Machine value for filtering: national | province | district | local. */
  coverageLevel: string;
  levels?: string[];
  hasTimeSeries: boolean;
  /** Both census years, where the site shows 2011 as well. */
  censusYears: number[] | null;
  value: { text: string; period: string; status: string | null } | null;
  /** Set when the figure is a leading member rather than a total. */
  leading: { memberName: string; memberCount: number } | null;
  points: { year: number; value: number }[];
  /** First and last year with a national value. Null for a snapshot. */
  span: { from: number; to: number } | null;
};

export type TopicOption = {
  id: string;
  slug: string;
  name: string;
  nameNe: string | null;
};

/** Rows a topic shows before it is opened. All of them are in the page. */
const FIRST = 4;
/** Not worth a button to hide one or two. */
const folds = (list: unknown[]) => list.length > FIRST + 2;

const COVERAGE_FILTERS = [
  { value: "all", label: "All levels" },
  { value: "national", label: "National" },
  { value: "province", label: "Province" },
  { value: "district", label: "District" },
  { value: "local", label: "Local government" },
  { value: "constituency", label: "Constituency" },
  { value: "market", label: "Market town" },
  { value: "sub", label: "Below national" },
];

function matchesCoverage(row: IndicatorRow, filter: string): boolean {
  if (filter === "all") return true;
  const levels = row.levels ?? [row.coverageLevel];
  if (filter === "sub") return levels.some((level) => level !== "national");
  return levels.includes(filter);
}

function History({
  row,
  color,
  from,
  to,
}: {
  row: IndicatorRow;
  color: string;
  from: number;
  to: number;
}) {
  if (row.points.length >= 3) {
    return (
      <div>
        <Spark points={row.points.slice(-30)} color={color} width={150} height={32} />
        {row.span && (
          <p className="text-ink-faint tabular mt-0.5 text-[10.5px]">
            {row.span.from}–{row.span.to}
          </p>
        )}
      </div>
    );
  }

  if (row.span) {
    const domain = to - from || 1;
    const at = (y: number) => ((y - from) / domain) * 100;
    return (
      <div className="w-full max-w-[150px]">
        <div className="bg-surface-sunken relative h-1 rounded-full" aria-hidden="true">
          <span
            className="absolute inset-y-0 rounded-full"
            style={{
              background: color,
              left: `${at(row.span.from)}%`,
              width: `${Math.max(at(row.span.to) - at(row.span.from), 1.5)}%`,
            }}
          />
        </div>
        <p className="text-ink-faint tabular mt-1.5 text-[10.5px]">
          {row.span.from}–{row.span.to}
        </p>
      </div>
    );
  }

  /*
    The "{year} only" chip is a claim about the whole series, so it is made
    only where the coverage scan agrees there is a single period. A measure
    with several periods and no drawable points (the budget's fiscal years,
    which are not calendar years and never reach `points`) gets nothing: its
    period already sits under the value, and a wrong "only" is worse than an
    empty cell. So does a row with no national figure at all.
  */
  if (!row.value || row.hasTimeSeries) return null;
  return (
    <span className="border-line text-ink-soft tabular inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px]">
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: color }}
      />
      {row.censusYears?.join(" and ") ?? `${row.value.period} only`}
    </span>
  );
}

/*
  Geographic depth as a glyph: four steps, nation to local government, filled
  as far as the measure goes. The words are still there -- as the accessible
  name and the hover title -- but a reader scanning 47 rows for "does this
  reach my district" matches a shape faster than a phrase, and the text label
  was a third of every row's grey ink. Constituency coverage is off the
  administrative ladder and keeps its words.
*/
const LADDER = ["national", "province", "district", "local"] as const;

function DepthPips({ level, label }: { level: string; label: string }) {
  const depth = LADDER.indexOf(level as (typeof LADDER)[number]);
  if (depth === -1) {
    return <span className="text-ink-faint text-[11px]">{label}</span>;
  }
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-[3px]"
    >
      {LADDER.map((l, i) => (
        <span
          key={l}
          className={`inline-block h-[7px] w-[7px] rounded-[2px] ${
            i <= depth ? "bg-series-1" : "bg-surface-sunken"
          }`}
        />
      ))}
    </span>
  );
}

export function IndicatorIndex({
  rows,
  topics,
}: {
  rows: IndicatorRow[];
  topics: TopicOption[];
}) {
  /*
    The filter state is read from the address on mount, not through
    useSearchParams.

    useSearchParams opts a component out of prerendering, and in a static
    export that means the Suspense fallback is what gets written to the HTML
    file. This list shipped empty for one commit: every indicator was in the
    RSC payload and none was in the document, so a crawler and a reader with
    JavaScript off both saw an Indicators page with no indicators. It passed
    typecheck, lint, 119 tests and the page checker, because all of them
    either run JavaScript or do not look.

    Reading window.location after mount costs one render and keeps the
    unfiltered list -- which is exactly what a crawler should see -- in the
    static HTML.
  */
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("all");
  const [coverage, setCoverage] = useState("all");
  const [open, setOpen] = useState<string[]>([]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setQuery(p.get("q") ?? "");
    setTopic(p.get("topic") ?? "all");
    setCoverage(p.get("coverage") ?? "all");
  }, []);

  const setParam = (key: string, value: string) => {
    if (key === "topic") setTopic(value);
    else if (key === "q") setQuery(value);
    else setCoverage(value);
    const next = new URLSearchParams(window.location.search);
    if (key === "q" ? !value : value === "all") next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    // replaceState, not push: filtering is adjusting one destination, and a
    // back button full of filter states makes leaving the page take six
    // presses. No router call, so the page does not re-render from the top.
    window.history.replaceState(
      null,
      "",
      query ? `${window.location.pathname}?${query}` : window.location.pathname,
    );
  };

  const clear = () => {
    setQuery("");
    setTopic("all");
    setCoverage("all");
    window.history.replaceState(null, "", window.location.pathname);
  };

  const term = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          (topic === "all" || r.topicId === topic) &&
          matchesCoverage(r, coverage) &&
          [
            r.name,
            r.nameNe,
            r.publisher,
            r.id === "local_government_expenditure" ? "local spending" : null,
          ].some((v) => v?.toLowerCase().includes(term)),
      ),
    [rows, topic, coverage, term],
  );

  // Topics that still have something in them after filtering. A heading over
  // an empty list is the "Coming soon" pattern in another costume.
  const grouped = useMemo(() => {
    const byTopic = new Map<string, IndicatorRow[]>();
    for (const r of shown) {
      byTopic.set(r.topicId, [...(byTopic.get(r.topicId) ?? []), r]);
    }
    const rank: Record<string, number> = {
      national: 0,
      province: 1,
      district: 2,
      local: 3,
    };
    return topics
      .filter((t) => byTopic.has(t.id))
      .map((t) => {
        const list = byTopic.get(t.id)!;
        // The deepest level anything in this topic reaches, so the closed row
        // answers "is there anything here for my district" without opening.
        const deepest = list.reduce(
          (best, r) =>
            (rank[r.coverageLevel] ?? 0) > (rank[best] ?? 0) ? r.coverageLevel : best,
          "national",
        );
        return {
          topic: t,
          rows: list,
          deepestLabel:
            list.find((r) => r.coverageLevel === deepest)?.coverageLabel ?? "National",
        };
      });
  }, [shown, topics]);

  /* The way through a page eleven phone screens long (UI improvement plan
     P7): the place page's sticky strip of anchor links, one per topic still
     showing. It follows the filters, so a strip never names an empty topic. */

  /*
    One shared year domain for every span bar, taken from the whole catalogue
    rather than from what is on screen. If it moved with the filter, the same
    measure would draw a different length depending on what else was listed,
    and the comparison the bars exist to support would be a lie.
  */
  const domain = useMemo(() => {
    const years = rows.flatMap((r) =>
      r.span ? [r.span.from, r.span.to] : r.value ? [Number(r.value.period)] : [],
    );
    const ok = years.filter((y) => Number.isFinite(y));
    return ok.length
      ? { from: Math.min(...ok), to: Math.max(...ok) }
      : { from: 0, to: 1 };
  }, [rows]);

  const filtered = topic !== "all" || coverage !== "all" || query !== "";

  return (
    <>
      {/* ------------------------------------------------------- controls */}
      <div className="indicator-tools frozen-index">
        <div className="dn-cat-head">
          <h1>Indicators</h1>
          <label>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="10" cy="10" r="7.3" />
              <path d="m15.5 15.5 6 6" />
            </svg>
            <input
              type="search"
              aria-label="Search indicators or publishers"
              placeholder="Search indicators or publishers"
              value={query}
              onChange={(e) => setParam("q", e.target.value)}
            />
          </label>
        </div>
        <nav aria-label="Filter by geographic level" className="dn-levels">
          {COVERAGE_FILTERS.filter((c) => c.value !== "sub").map((c) => (
            <button
              key={c.value}
              aria-pressed={coverage === c.value}
              onClick={() => setParam("coverage", c.value)}
            >
              {c.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="dn-catalogue-body">
        <aside>
          <nav aria-label="Filter by topic">
            <button
              aria-pressed={topic === "all"}
              onClick={() => setParam("topic", "all")}
            >
              All topics
            </button>
            {topics.map((t) => (
              <button
                key={t.id}
                aria-pressed={topic === t.id}
                onClick={() => setParam("topic", t.id)}
              >
                {t.name}
              </button>
            ))}
          </nav>
          <label>
            Topic
            <select value={topic} onChange={(e) => setParam("topic", e.target.value)}>
              <option value="all">All topics</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </aside>
        <div>
          <div className="dn-catalogue-count" role="status">
            {shown.length} indicators · Figures for Nepal
            {filtered && <button onClick={clear}>Clear filters</button>}
          </div>
          {grouped.length === 0 && (
            <p>No indicators match. Try another name or clear the filters.</p>
          )}
          {grouped.map(({ topic: t, rows: list, deepestLabel }) => (
            <section
              key={t.id}
              id={`topic-${t.slug}`}
              /*
            Sized to the row, not to the viewport. With the name column as a
            bare `1fr` it took 600px at 1440 and opened a 560px gap between a
            measure's name and its value -- the same stretch that left the
            About page's sidebar floating away from its prose.
          */
              className="indicator-group"
            >
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 className="flex items-baseline gap-2.5">
                  <span
                    aria-hidden
                    className="inline-block h-4 w-[3px] self-center"
                    style={{ background: readerBlue }}
                  />
                  {t.name}
                </h2>
                <p className="text-ink-faint text-[12px]">
                  {list.length} indicator{list.length === 1 ? "" : "s"} · {deepestLabel}
                  {" · "}
                  <Link href={`/topics/${t.slug}/`}>View topic →</Link>
                </p>
              </div>

              <ul className="divide-line mb-6 divide-y">
                {list.map((r, i) => (
                  <li
                    key={r.id}
                    hidden={
                      !filtered && !open.includes(t.id) && folds(list) && i >= FIRST
                    }
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2.5 py-4 sm:grid-cols-[minmax(0,1fr)_11rem_11.5rem] [&[hidden]]:hidden"
                  >
                    <div className="min-w-0">
                      <span className="flex items-baseline gap-2.5">
                        <Link
                          href={`/indicators/${r.slug}/`}
                          className="text-[14px] font-medium"
                        >
                          {r.name}
                        </Link>
                        <DepthPips level={r.coverageLevel} label={r.coverageLabel} />
                      </span>
                      <span className="text-ink-faint text-[11px]">
                        {[r.unitName, r.publisher].filter(Boolean).join(" · ")}
                      </span>
                    </div>

                    <div className="text-right sm:text-left">
                      {r.value ? (
                        <>
                          <div className="text-ink tabular text-[17px] leading-snug font-semibold">
                            {r.value.text}
                          </div>
                          {/* A distribution has no national total. Name the member
                          the figure belongs to, so the column cannot be read
                          as one of national totals. */}
                          {r.leading && (
                            <div className="text-ink-faint mt-0.5 text-[10.5px]">
                              largest of {r.leading.memberCount}: {r.leading.memberName}
                            </div>
                          )}
                          {/* The period and its status travel with the figure.
                          A projection shown as a bare number is the one
                          mistake this platform cannot make. */}
                          <div className="text-ink-faint tabular mt-0.5 text-[10.5px]">
                            {r.value.period}
                            {r.value.status && ` ${r.value.status}`}
                          </div>
                        </>
                      ) : (
                        /* No national figure is a fact about the measure's shape,
                       not a hole in the data: seats by constituency have no
                       meaningful national row. A bare dash read as breakage. */
                        <span className="text-ink-faint text-[12px]">
                          {r.coverageLevel === "constituency"
                            ? "per constituency, no national figure"
                            : r.coverageLevel === "market"
                              ? "per town, no national figure"
                              : "no national figure"}
                        </span>
                      )}
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <History
                        row={r}
                        color={readerBlue}
                        from={domain.from}
                        to={domain.to}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              {!filtered && folds(list) && !open.includes(t.id) && (
                <button
                  className="dn-cta dn-cta-wide dn-show-all"
                  onClick={(e) => {
                    const rows = e.currentTarget.previousElementSibling;
                    setOpen([...open, t.id]);
                    // The button goes, so focus moves to the first row it opened.
                    requestAnimationFrame(() =>
                      rows?.children[FIRST]?.querySelector("a")?.focus({
                        preventScroll: true,
                      }),
                    );
                  }}
                >
                  Show all {list.length} in {t.name}
                </button>
              )}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
