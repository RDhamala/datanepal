"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/kit/Link";
import { Spark } from "@/components/prototype/Spark";
import { topicColor } from "@/components/kit/topic";
import { ROLE } from "@/components/editorial/system";
import { SectionTabs } from "@/components/kit/PlaceNav";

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

const COVERAGE_FILTERS = [
  { value: "all", label: "Any level" },
  { value: "national", label: "Nepal" },
  { value: "province", label: "Province" },
  { value: "district", label: "District" },
  { value: "local", label: "Local government" },
  { value: "constituency", label: "Constituency" },
  { value: "sub", label: "Below national" },
];

function matchesCoverage(row: IndicatorRow, filter: string): boolean {
  if (filter === "all") return true;
  const levels = row.levels ?? [row.coverageLevel];
  if (filter === "sub") return levels.some((level) => level !== "national");
  return levels.includes(filter);
}

/*
  How deep the catalogue goes, drawn rather than asserted.

  "Five of 36 measures go below the national level" was a sentence in a
  paragraph, and it is the single fact a reader arrives with: can I get this
  for my district? A bar per depth answers it before any reading, and it
  responds to the filters, so narrowing to one topic shows that topic's shape.
*/
const DEPTHS = [
  { level: "local", label: "To local government" },
  { level: "district", label: "To district" },
  { level: "province", label: "To province" },
  { level: "constituency", label: "By constituency" },
  { level: "national", label: "National only" },
] as const;

function CoverageStrip({
  rows,
  className = "",
}: {
  rows: IndicatorRow[];
  className?: string;
}) {
  const counts = DEPTHS.map((d) => ({
    ...d,
    n: rows.filter((r) => r.coverageLevel === d.level).length,
  })).filter((d) => d.n > 0);
  if (!rows.length) return null;
  const max = Math.max(...counts.map((c) => c.n));

  return (
    <figure className={`m-0 ${className}`}>
      <figcaption className="text-label text-ink-faint mb-3 uppercase">
        Geographic coverage
      </figcaption>
      <ul className="space-y-1.5">
        {counts.map((c) => (
          <li
            key={c.level}
            className="grid grid-cols-[minmax(7rem,11rem)_minmax(0,1fr)_2rem] items-center gap-3"
          >
            <span className="text-ink-soft truncate text-[12px]">{c.label}</span>
            <span
              className="bg-surface-sunken block h-2.5 overflow-hidden rounded-full"
              aria-hidden="true"
            >
              <span
                className="bg-series-1 block h-full rounded-full"
                style={{ width: `${(c.n / max) * 100}%` }}
              />
            </span>
            <span className="text-ink tabular text-right text-[12px]">{c.n}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/*
  A measure's history, drawn as whichever shape it actually has.

  This used to be two columns: a span bar on a shared 1960--2025 timeline, and
  a sparkline beside it. The shared timeline was the right instinct drawn too
  faintly -- a 4px-high grey wire with a dot on it reads as a broken slider,
  and for the census topics (one period each) it left the top of the page a
  field of dots on wires, which is most of what made the index feel empty.

  One cell now carries the history, shaped by what exists:

    - three or more periods: the sparkline, with its year range under it, so
      the shape and the extent arrive together;
    - exactly two: the span bar, still on the shared domain;
    - one: a plain year chip -- a snapshot is a fact, not a degenerate trend,
      and drawing it as a point on an empty timeline made it look like less
      than it is.
*/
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
      {`${row.value.period} only`}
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [coverage, setCoverage] = useState("all");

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

  const activeFilters = Number(topic !== "all") + Number(coverage !== "all");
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
          series: list.filter((r) => r.hasTimeSeries).length,
        };
      });
  }, [shown, topics]);

  /* The way through a page eleven phone screens long (UI improvement plan
     P7): the place page's sticky strip of anchor links, one per topic still
     showing. It follows the filters, so a strip never names an empty topic. */
  const jumps = useMemo(
    () => grouped.map(({ topic: t }) => ({ id: `topic-${t.slug}`, label: t.name })),
    [grouped],
  );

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

  const localCount = rows.filter((row) => row.coverageLevel === "local").length;
  const filtered = topic !== "all" || coverage !== "all" || query !== "";

  return (
    <>
      {/* ------------------------------------------------------- controls */}
      <div className="indicator-tools" data-open={filtersOpen}>
        <div className="indicator-fields">
          <label>
            Find an indicator
            <input
              type="search"
              value={query}
              placeholder="Name or publisher"
              onChange={(event) => setParam("q", event.target.value)}
            />
          </label>
          <button
            type="button"
            className="indicator-toggle"
            aria-expanded={filtersOpen}
            aria-controls="topic-options coverage-options"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            Filters{activeFilters ? ` (${activeFilters})` : ""}{" "}
            <span aria-hidden="true">{filtersOpen ? "−" : "+"}</span>
          </button>
          <div id="topic-options" className="flex items-center gap-2">
            <label
              htmlFor="topic-filter"
              className="text-label text-ink-faint uppercase"
            >
              Topic
            </label>
            <select
              id="topic-filter"
              value={topic}
              onChange={(e) => setParam("topic", e.target.value)}
              className="border-line text-ink focus-visible:outline-accent rounded-md border px-2 py-1 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              <option value="all">All topics</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div id="coverage-options" className="flex items-center gap-2">
            <label
              htmlFor="coverage-filter"
              className="text-label text-ink-faint uppercase"
            >
              Available for
            </label>
            <select
              id="coverage-filter"
              value={coverage}
              onChange={(e) => setParam("coverage", e.target.value)}
              className="border-line text-ink focus-visible:outline-accent rounded-md border px-2 py-1 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              {COVERAGE_FILTERS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <p className="text-ink-faint text-[12px]" aria-live="polite">
            {filtered
              ? `${shown.length} of ${rows.length} indicators`
              : `${rows.length} indicators · ${localCount} local`}
            {filtered && (
              <>
                {" · "}
                <button
                  type="button"
                  onClick={clear}
                  className="underline underline-offset-2"
                >
                  clear filters
                </button>
              </>
            )}
          </p>
        </div>

        {/* ---------------------------------------------------- coverage */}
        <CoverageStrip rows={shown} />
      </div>

      {/* ---------------------------------------------------------- list */}
      {grouped.length === 0 && (
        <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
          No indicators match. Try another name or clear the filters.
        </p>
      )}

      {/*
        An open list, with topic as a heading rather than a lid.

        This was a run of `<details>`, collapsed by default, which made the
        page O(topics) tall instead of O(indicators). That was the right
        instinct about length and the wrong trade: the page's first impression
        was ten grey rows and no data, and the one chart it had was behind a
        click. A catalogue that shows nothing until you open it is a table of
        contents, not an index.

        Length is solved where it was actually coming from. Each row carried
        its definition as a paragraph -- 185px a row, 6,686px of page -- and
        the definition is on the indicator's own page, one click away, next to
        the chart that gives it context. Without it the unfiltered list
        measures 4,848px with all 36 rows, 36 span bars and 28 sparklines
        showing, against 6,686px that showed none of them.

        The topic dropdown above still narrows to one domain, which is what
        the lids were really being used for.
      */}
      {jumps.length >= 4 && (
        <SectionTabs key={jumps.map((j) => j.id).join()} sections={jumps} />
      )}
      {grouped.map(({ topic: t, rows: list, deepestLabel, series }) => (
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
            <h2
              className="text-ink flex items-baseline gap-2.5 text-[clamp(1.25rem,1.1rem+0.5vw,1.5rem)] leading-tight font-semibold tracking-[-0.01em]"
              style={ROLE.section}
            >
              <span
                aria-hidden
                className="inline-block h-4 w-[3px] self-center"
                style={{ background: topicColor(t.slug) }}
              />
              {t.name}
              {t.nameNe && (
                <span
                  className="text-ink-faint ne ml-1 text-[14px] font-normal"
                  lang="ne"
                >
                  {t.nameNe}
                </span>
              )}
            </h2>
            <p className="text-ink-faint text-[12px]">
              {list.length} indicator{list.length === 1 ? "" : "s"} · {deepestLabel}
              {series > 0 && ` · ${series} with a time series`}
              {" · "}
              <Link href={`/topics/${t.slug}/`}>charts and rankings →</Link>
            </p>
          </div>

          <ul className="divide-line mb-6 divide-y">
            {list.map((r) => (
              <li
                key={r.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2.5 py-4 sm:grid-cols-[minmax(0,1fr)_11rem_11.5rem]"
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
                  {r.nameNe && (
                    <span className="text-ink-faint ne mr-2 text-[12px]" lang="ne">
                      {r.nameNe}
                    </span>
                  )}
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
                        : "no national figure"}
                    </span>
                  )}
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <History
                    row={r}
                    color={topicColor(t.slug)}
                    from={domain.from}
                    to={domain.to}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
