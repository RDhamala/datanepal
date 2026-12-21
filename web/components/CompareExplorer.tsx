"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CopyLink } from "@/components/kit/CopyLink";
import { ComparePanel } from "@/components/viz/ComparePanel";
import { pickMeasure } from "@/lib/compare-measure";
import { parentLine, prepare, rankPlaces, type Entry } from "@/lib/search-match";
import { TYPE_CODE } from "@/lib/search-normalize.mjs";
import type { Unit } from "@/lib/types";
import { formatWithUnit, formatNumber } from "@/lib/format";
import { TYPE } from "@/lib/viz";

/*
  Comparison across the hierarchy, rather than within one parent.

  Every place page could already compare its own children -- a province its
  districts, a district its local governments -- and that is the comparison the
  data made easy rather than the one a reader arrives with. Humla against
  Kathmandu is two districts in different provinces; a ward officer comparing
  their municipality with the three next to it is four places under three
  parents. Neither was expressible.

  The selected measure drives both the summary bars and the detailed table.

  Two guards exist here that a within-parent comparison never needed. Mixing
  levels is allowed, because comparing a municipality with its district is a
  reasonable question -- but one of those contains the other, and the page says
  so rather than letting a reader read two independent figures. And the panel
  never offers a total: these places may overlap, and summing a rate is wrong
  even when they do not.
*/

const TYPE_LABEL: Record<string, string> = {
  country: "Country",
  province: "Province",
  district: "District",
  municipality: "Municipality",
  rural_municipality: "Rural municipality",
  metropolitan: "Metropolitan city",
  sub_metropolitan: "Sub-metropolitan city",
};

type Measure = {
  id: string;
  label: string;
  name: string;
  unitId: string;
  unitName: string | null;
  unitKind: string | null;
  unitSymbol: string | null;
  additive: boolean;
};

type Row = [
  path: string,
  name: string,
  nameNe: string | null,
  type: string,
  ancestors: string[],
  values: (number | null)[],
  /** Alternative spellings a source publishes, on the rows that have one */
  aliases?: string[],
];

export type Index = { period: string; measures: Measure[]; places: Row[] };

/** What the page needs to read: the address's query, or none before hydration. */
type Query = Pick<URLSearchParams, "get" | "has" | "toString">;
const NO_QUERY: Query = new URLSearchParams();

/** Up to five. Beyond that the bars are too short to compare and the table
 *  scrolls sideways, which is the opposite of seeing things side by side. */
const MAX = 5;

type Props = {
  initial: string[];
  /**
   * The example's places, Nepal and the measures, cut from the index at build
   * time (about 1.5 KB). Enough to draw the example comparison before the
   * whole index -- 175 KB, every place -- has arrived.
   */
  seed: Index;
};

export function CompareExplorer(props: Props) {
  return <Comparison {...props} params={useSearchParams()} />;
}

/*
  The same comparison, drawn at build time for the instant before scripts run.

  useSearchParams cannot be read while prerendering, so everything under it
  used to arrive as one line, "Loading places…", and the example appeared only
  after the framework had hydrated and the whole index had downloaded behind
  it: 4.2 s on slow 4G and 14.5 s on 3G, against about 1.9 s and 5.8 s for
  every other page on the site. This renders the example from the seed with
  no query, as the Suspense fallback, so it is in the HTML. When the explorer
  takes over with no ?p= in the address it draws the same thing, so the swap
  moves nothing.
*/
export function CompareExample(props: Props) {
  return <Comparison {...props} params={NO_QUERY} />;
}

function Comparison({ initial, seed, params }: Props & { params: Query }) {
  const router = useRouter();
  const pathname = usePathname();

  const [index, setIndex] = useState<Index | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "error">("idle");
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => {
    const raw = params.get("p");
    const paths = raw === null ? initial : raw.split(",").filter(Boolean);
    return [
      ...new Set(paths.filter((p) => !index || index.places.some((r) => r[0] === p))),
    ].slice(0, MAX);
  }, [params, initial, index]);

  // Load just the comparison UI's measures on this route.
  useEffect(() => {
    let cancelled = false;
    setLoadState("loading");
    import("@/generated/compare-index.json")
      .then(({ default: data }) => {
        if (!cancelled) {
          setIndex(data as unknown as Index);
          setLoadState("idle");
        }
      })
      .catch(() => {
        if (!cancelled) setLoadState("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The whole index once it is here, the seed until then. Selection is still
  // checked against the whole index only: a shared link's places are not in
  // the seed, and must not be dropped as unknown while it loads.
  const data = index ?? seed;
  const byPath = useMemo(() => new Map(data.places.map((r) => [r[0], r])), [data]);

  /*
    Both halves of a comparison live in the address: `p` for the places and
    `m` for the measure a reader chose, so a link reopens exactly what was
    sent. replace, not push: a comparison is one destination a reader adjusts,
    and filling their back button with every intermediate selection would make
    leaving the page take six presses.
  */
  const setParams = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params.toString());
    change(next);
    // Paths are slugs joined by "/" and ",", both safe in a query string, so
    // they are left readable rather than percent-encoded: a shared link
    // should say ?p=bagmati/kathmandu,karnali/humla.
    const query = next.toString().replace(/%2F/gi, "/").replace(/%2C/gi, ",");
    router.replace(`${pathname}?${query}`, { scroll: false });
  };
  const setSelection = (paths: string[]) =>
    setParams((next) => {
      // An empty selection is intentional. Only a missing parameter opens the demo.
      next.set("p", paths.join(","));
      if (!paths.length) next.delete("m");
    });

  const add = (path: string) => {
    if (selected.includes(path) || selected.length >= MAX) return;
    setSelection([...selected, path]);
    setQuery("");
    inputRef.current?.focus();
  };
  /*
    Removing a place deletes the button that was pressed, and a focused
    element that leaves the DOM drops focus to <body>: a keyboard user's next
    Tab started again from "Skip to content". Focus moves instead to the chip
    that slid into its place, or the one before it, or the search box once
    none are left. The URL update is asynchronous, so this waits for the
    selection to change rather than guessing when the chip is gone.
  */
  const chipsRef = useRef<HTMLUListElement>(null);
  const refocus = useRef<number | null>(null);
  const remove = (path: string) => {
    refocus.current = selected.indexOf(path);
    setSelection(selected.filter((p) => p !== path));
  };
  useEffect(() => {
    const i = refocus.current;
    if (i === null) return;
    refocus.current = null;
    const chips = chipsRef.current?.querySelectorAll<HTMLButtonElement>("button");
    if (chips?.length) chips[Math.min(i, chips.length - 1)].focus();
    else inputRef.current?.focus();
  }, [selected]);

  /* ----------------------------------------------------------- suggestions */

  /*
    The same matcher as site search (lib/search-match.ts), fed the comparison
    index's places: punctuation and spacing tolerant, Nepali with or without
    its type word, published alternative spellings, and a type word or parent
    in the query ("Kathmandu district", "Madi Chitawan") to pick between
    namesakes. It used to be a lowercase prefix test, which missed "Chitwan"
    and "Balan Bihul" and could not tell the two Kathmandus apart by typing.
  */
  const searchable = useMemo(() => {
    if (!index) return null;
    const nameByPath = new Map(index.places.map((r) => [r[0], r[1]]));
    const entries: Entry[] = index.places.map((r) => ({
      k: "place",
      t: r[1],
      n: r[2],
      // Parents' published names, nearest first, Nepal left out: "Humla,
      // Karnali". Names, not de-slugged paths: "nawalparasi-east" is neither.
      // Ties are offered coarsest first (TYPE_ORDER), so Nepal is never buried.
      c: r[4]
        .filter((a) => a !== "nepal")
        .map((a) => nameByPath.get(a) ?? "")
        .join(", "),
      h: r[0],
      y: TYPE_CODE[r[3]],
      a: r[6],
    }));
    return prepare(entries);
  }, [index]);

  const ranked = useMemo(() => {
    if (!searchable || !query.trim()) return { list: [], exact: false };
    const { matches, exact } = rankPlaces(searchable, query);
    return {
      list: matches.filter((m) => !selected.includes(m.place.e.h)).slice(0, 8),
      exact: exact && !selected.includes(matches[0].place.e.h),
    };
  }, [searchable, query, selected]);
  const suggestions = ranked.list;

  const listRef = useRef<HTMLUListElement>(null);
  const focusSuggestion = (i: number) => {
    const buttons = listRef.current?.querySelectorAll("button");
    if (!buttons?.length) return;
    buttons[(i + buttons.length) % buttons.length].focus();
  };
  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" && suggestions.length) {
      e.preventDefault();
      focusSuggestion(0);
    } else if (e.key === "Escape") {
      setQuery("");
    } else if (e.key === "Enter" && suggestions.length) {
      e.preventDefault();
      // Only a place named outright is added on Enter. "Kathmandu" is a
      // district and a city; adding either on a guess is how a reader ends up
      // comparing the wrong one without noticing.
      if (ranked.exact) add(suggestions[0].place.e.h);
      else focusSuggestion(0);
    }
  };
  const onSuggestionKey = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (e.key === "ArrowUp" && i === 0) inputRef.current?.focus();
      else focusSuggestion(i + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Escape") {
      setQuery("");
      inputRef.current?.focus();
    }
  };

  /* --------------------------------------------------------------- panel */

  const rows = selected
    .map((p) => byPath.get(p))
    .filter((r): r is Row => r !== undefined);

  const unitFor = (m: Measure): Unit | undefined =>
    ({
      unit_id: m.unitId,
      name_en: m.unitName ?? m.unitId,
      name_ne: null,
      unit_kind: m.unitKind ?? "count",
      symbol: m.unitSymbol,
      currency_code: null,
      price_basis: null,
    }) as unknown as Unit;

  /*
    Nepal, when it is chosen, is the national benchmark rather than a peer:
    every other place is inside it. It is labelled so in the chips and in the
    table, rather than sitting in the ranking as if it were a fifth district.
  */
  const isBenchmark = (r: Row) => r[3] === "country";
  /*
    Two chosen places can share a name -- Kathmandu the district and the
    metropolitan city inside it -- and a table with two rows reading
    "Kathmandu" cannot be read. Where a name repeats, each carries its type.
  */
  const repeated = new Set(
    rows.map((r) => r[1]).filter((n, i, all) => all.indexOf(n) !== i),
  );
  const nameOf = (r: Row) => {
    if (!repeated.has(r[1])) return r[1];
    const parent = r[4].map((id) => byPath.get(id)).find((a) => a?.[3] === "district");
    return `${r[1]} (${TYPE_LABEL[r[3]] ?? r[3]}${parent ? ", " + parent[1] : ""})`;
  };
  const typeLabelOf = (r: Row) => {
    if (isBenchmark(r)) return "National benchmark";
    const type = TYPE_LABEL[r[3]] ?? r[3];
    const parent = byPath.get(r[4][0]);
    return repeated.has(r[1]) && parent?.[3] === "district"
      ? type + ", " + parent[1]
      : type;
  };

  const panelPlaces = rows.map((r) => ({
    placeId: r[0],
    name: isBenchmark(r) ? `${r[1]} (national benchmark)` : nameOf(r),
    href: r[0] === "nepal" ? "/np/" : `/np/${r[0]}/`,
    values: Object.fromEntries(
      data.measures
        .map((m, i) => [m.id, r[5][i]] as const)
        .filter(([, v]) => v !== null && v !== undefined),
    ) as Record<string, number>,
  }));

  /*
    Containment, named.

    Comparing Kathmandu with Bagmati is a fair question and a trap: one is
    inside the other, so the two figures are not independent and the larger
    already includes the smaller. Refusing the comparison would be
    paternalistic; letting it pass silently is how a reader ends up adding them.
  */
  const contained = (() => {
    // Grouped by the containing place. Listing each pair separately produced
    // "Nepal contains Humla; Nepal contains Kathmandu; Nepal contains Manang;
    // Nepal contains Sarlahi", which says one thing four times.
    const byParent = new Map<string, string[]>();
    for (const child of rows) {
      for (const parent of rows) {
        if (!child[4].includes(parent[0])) continue;
        byParent.set(nameOf(parent), [
          ...(byParent.get(nameOf(parent)) ?? []),
          nameOf(child),
        ]);
      }
    }
    return [...byParent.entries()].map(([parent, children]) => {
      const list =
        children.length === 1
          ? children[0]
          : `${children.slice(0, -1).join(", ")} and ${children.at(-1)}`;
      return `${parent} contains ${list}`;
    });
  })();

  /* ------------------------------------------------------------- measure */

  // A reader's ?m= wins; otherwise a common rate across unlike levels, else
  // population. See lib/compare-measure.ts.
  const measures = data.measures;
  const { measure, mixedLevels } = pickMeasure(measures, rows, params.get("m"));

  const chooseMeasure = (id: string) =>
    setParams((next) => {
      next.set("m", id);
    });

  const panelMetrics = measures.map((m) => ({
    id: m.id,
    label: m.label,
    unit: unitFor(m),
    isAdditive: m.additive,
  }));
  const metricIndex = measures.findIndex((m) => m.id === measure);
  const metric = measures[metricIndex];
  const sorted = [...rows].sort(
    (a, b) => (b[5][metricIndex] ?? -Infinity) - (a[5][metricIndex] ?? -Infinity),
  );
  const reported = sorted
    .map((r) => r[5][metricIndex])
    .filter((v): v is number => v != null);
  const percentage = metric?.unitSymbol === "%";
  const ceiling = percentage ? 100 : Math.max(1, ...reported);
  const gap = reported.length > 1 ? reported[0] - reported[reported.length - 1] : null;
  const candidates =
    rows.length === 1 && index
      ? index.places
          .filter(
            (r) =>
              r[0] !== rows[0][0] &&
              (rows[0][3] === "country"
                ? r[3] === "province"
                : r[4][0] === rows[0][4][0] && r[4].length === rows[0][4].length),
          )
          .slice(0, 3)
      : [];
  return (
    <div className="comparison">
      {/* ------------------------------------------------------ selection */}
      <div className="compare-controls">
        <label
          htmlFor="compare-add"
          className="text-label text-ink-faint mb-1 block uppercase"
        >
          Add a place
        </label>
        <p id="compare-instruction" className="text-ink-soft mb-3 text-[14px]">
          {params.has("p") ? (
            `${selected.length} of ${MAX} selected.${rows.length < 2 ? " Choose at least two." : ""}`
          ) : (
            <>
              <span className="compare-example">Example comparison. </span>
              <span className="compare-help">Add a place or clear the example.</span>
            </>
          )}
        </p>

        <div className="flex flex-wrap items-start gap-3">
          <div className="relative w-full max-w-md">
            <input
              id="compare-add"
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKey}
              aria-describedby="compare-instruction"
              // Read-only rather than disabled when full: disabling the
              // focused field as the fifth place is added dropped keyboard
              // focus to the top of the document.
              disabled={!index}
              readOnly={selected.length >= MAX}
              placeholder={
                selected.length >= MAX
                  ? `Five places is the maximum`
                  : "Search for a place"
              }
              autoComplete="off"
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="compare-suggestions"
              className="border-line focus-visible:outline-accent w-full rounded-md border px-3 py-2 text-[14px] read-only:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-50"
            />

            {suggestions.length > 0 && (
              <ul
                ref={listRef}
                id="compare-suggestions"
                // Above the comparison table, whose sticky place column is
                // z-10 and painted over the list when the two tied.
                className="border-line bg-surface divide-line absolute z-40 mt-1 w-full divide-y rounded-md border shadow-sm"
              >
                {suggestions.map(({ place, alias }, i) => (
                  <li key={place.e.h}>
                    {/*
                      Type and parent, always. Four places are called Madi
                      and 22 local-government names are shared, so a list of
                      bare names is a list a reader cannot choose from. Laid
                      out as site search lays it out: name and type on the
                      first line, parents underneath, so a long parent line
                      wraps instead of squeezing the name on a phone.
                    */}
                    <button
                      type="button"
                      onClick={() => add(place.e.h)}
                      onKeyDown={(e) => onSuggestionKey(e, i)}
                      className="hover:bg-surface-sunken focus-visible:bg-surface-sunken block w-full px-3 py-2 text-left"
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-ink min-w-0 text-[14px]">
                          {place.e.t}
                          {place.e.n && (
                            <span
                              className="text-ink-faint ne ml-2 text-[12px]"
                              lang="ne"
                            >
                              {place.e.n}
                            </span>
                          )}
                        </span>
                        <span
                          className="text-ink-soft shrink-0 font-medium"
                          style={{ fontSize: TYPE.small }}
                        >
                          {TYPE_LABEL[place.type ?? ""] ?? place.type}
                        </span>
                      </span>
                      <span
                        className="text-ink-faint mt-0.5 block"
                        style={{ fontSize: 12 }}
                      >
                        {[alias ? `Also written ${alias}` : "", parentLine(place)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Chosen places, removable. */}
        {rows.length > 0 && (
          <ul ref={chipsRef} className="mt-4 flex flex-wrap gap-2">
            {rows.map((r) => (
              <li key={r[0]}>
                <button
                  type="button"
                  onClick={() => remove(r[0])}
                  className="border-line-strong text-ink-soft hover:bg-surface-sunken focus-visible:outline-accent after:text-ink-faint inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] after:content-['×'] focus-visible:outline-2 focus-visible:outline-offset-1"
                  /*
                    The accessible name has to contain the visible one, in the
                    order it is read (WCAG 2.5.3). It was "Remove Nepal" over a
                    chip reading "Nepal Country", so a voice-control user
                    saying what they could see missed the control.

                    The name and the type are two separate spans with a real
                    space between them. Without it they concatenate to
                    "NepalCountry" in the text layer -- the flex `gap` is a
                    layout gap, not a word break -- and the accessible name no
                    longer contains the visible text. The "×" is drawn by a
                    pseudo-element for the same reason: visible, and not part
                    of the name either side of the comparison.
                  */
                  aria-label={`${r[1]} ${typeLabelOf(r)}, remove`}
                >
                  <span>{r[1]}</span>{" "}
                  <span className="text-ink-faint" style={{ fontSize: TYPE.micro }}>
                    {typeLabelOf(r)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {rows.length === 1 && candidates.length > 0 && (
          <div className="peer-shortcuts">
            <span>Compare with</span>
            {candidates.map((r) => (
              <button key={r[0]} type="button" onClick={() => add(r[0])}>
                {r[1]}
              </button>
            ))}
          </div>
        )}
        {rows.length > 0 &&
          rows.length < MAX &&
          !selected.includes("nepal") &&
          byPath.has("nepal") && (
            <button
              className="compare-reset"
              type="button"
              onClick={() => add("nepal")}
            >
              Add Nepal
            </button>
          )}
        {selected.length > 0 && (
          <button
            className="compare-reset"
            type="button"
            onClick={() => {
              setQuery("");
              // This button leaves with the selection; the search box is next.
              refocus.current = 0;
              setSelection([]);
            }}
          >
            {params.has("p") ? "Clear places" : "Clear example"}
          </button>
        )}
        {/* The address is the comparison (?p= places, &m= measure), so the
            link copied is the page's own, as it stands. */}
        {rows.length >= 2 && (
          <CopyLink label="Copy link" className="mt-3 text-[13px]" />
        )}
      </div>

      {/* --------------------------------------------------------- states */}
      {loadState === "error" && (
        <p className="text-ink-soft max-w-prose text-[14px]">
          The place list could not load. <a href="/places/">Browse places</a> or reload
          this page to try again.
        </p>
      )}

      {loadState === "loading" && !index && rows.length < selected.length && (
        <p className="text-ink-faint text-[14px]">Loading places…</p>
      )}

      {/* ---------------------------------------------------------- panel */}
      {metric && rows.length >= 2 && (
        <section className="comparison-result" aria-label="Comparison results">
          <label>
            Compare by
            <select value={measure} onChange={(e) => chooseMeasure(e.target.value)}>
              {measures.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <p className="comparison-period">
            {data.period} census · National Statistics Office
          </p>
          <p aria-live="polite" className="comparison-finding">
            {gap === null
              ? "Too few published values to calculate the difference."
              : gap === 0
                ? "The reported values are equal."
                : `The gap between ${nameOf(sorted[0])} and ${nameOf(sorted[reported.length - 1])} is ${percentage ? (gap < 0.05 ? "less than 0.1" : gap.toFixed(1)) + " percentage points" : formatNumber(gap) + " " + (metric.unitName === "Persons" ? "people" : (metric.unitName ?? "")).toLowerCase()}.`}
          </p>
          <ol className="comparison-bars">
            {sorted.map((r) => {
              const value = r[5][metricIndex];
              return (
                <li key={r[0]}>
                  <a href={r[0] === "nepal" ? "/np/" : "/np/" + r[0] + "/"}>
                    {nameOf(r)}
                  </a>
                  <strong>
                    {value == null
                      ? "Unavailable"
                      : formatWithUnit(value, unitFor(metric))}
                  </strong>
                  <div aria-hidden="true">
                    {value != null && (
                      <span
                        style={{
                          width: (value / ceiling) * 100 + "%",
                          background: isBenchmark(r)
                            ? "var(--color-ink-faint)"
                            : percentage
                              ? "var(--color-topic-education)"
                              : "var(--color-topic-population)",
                        }}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {contained.length > 0 && (
            <p className="comparison-note">
              {contained.join(". ")}. These totals overlap. Avoid adding them together.
            </p>
          )}
          {mixedLevels && metric.additive && (
            <p className="comparison-note">
              These places cover different geographic levels. Choose literacy rate to
              compare percentages.
            </p>
          )}
          <details className="comparison-table">
            <summary>All measures in a table</summary>
            <ComparePanel
              places={panelPlaces}
              metrics={panelMetrics}
              peerLabel="Places"
              sortBy={measure}
              setSortBy={chooseMeasure}
            />
          </details>
        </section>
      )}
    </div>
  );
}
