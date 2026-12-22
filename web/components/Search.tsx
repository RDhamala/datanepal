"use client";

import { countPilot } from "@/lib/pilot";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "@/components/kit/Link";
import { useRouter } from "next/navigation";
import { loadSearchIndex } from "@/lib/search-load";
import { MAX_RESULTS, search, type Result, type SearchIndex } from "@/lib/search-match";

/*
  Search over places, topics, indicators and datasets.

  The index is built from published data (scripts/build-search-index.mjs) and
  fetched lazily on first focus, so it costs nothing until someone actually
  intends to search. About 900 entries at 150 KB uncompressed is small enough
  to filter synchronously on every keystroke without debouncing. What a query
  means and how results rank is lib/search-match.ts; this file only draws it.

  This is the only client-side JavaScript on most pages. It earns that: there
  is no way to search 753 local units from a static HTML crawl.

  Accessibility follows the combobox pattern: aria-expanded on the input,
  aria-activedescendant tracking the highlighted option, arrow keys to move,
  Enter to open, Escape to dismiss, and a polite live region announcing the
  result count so the list is not silent to anyone not watching it. It degrades
  to a plain text input with no script, which is honest rather than broken --
  the visible affordance is a filter over links, not a promise of server-side
  search.
*/

type LoadState = "idle" | "loading" | "ready" | "error";

export function Search({
  size = "default",
  placeholder = "Search places, indicators, datasets…",
  examples,
  onExplore,
}: {
  size?: "default" | "large" | "home";
  placeholder?: string;
  examples?: string[];
  onExplore?: (path: string) => Promise<boolean>;
}) {
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [state, setState] = useState<LoadState>("idle");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  /** Said once when Enter is pressed on an ambiguous query, then cleared. */
  const [prompt, setPrompt] = useState("");
  const router = useRouter();
  const listId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = () => {
    if (index || state === "loading") return;
    setState("loading");
    loadSearchIndex().then(
      (ready) => {
        setIndex(ready);
        setState("ready");
      },
      () => setState("error"),
    );
  };

  const trimmed = query.trim();
  const outcome = useMemo(
    () =>
      index && trimmed
        ? search(index, trimmed)
        : { results: [] as Result[], ambiguous: false, note: null },
    [index, trimmed],
  );
  const { results, ambiguous, note } = outcome;

  /*
    The first result is highlighted -- and Enter opens it -- only when the
    query has one best answer. "Kathmandu" is a district and a metropolitan
    city; preselecting either would send half the people typing it to the
    wrong level of government, so nothing is highlighted until they choose.
  */
  useEffect(() => {
    setActive(ambiguous ? -1 : 0);
    setPrompt("");
  }, [query, ambiguous, index]);

  // Close on a press outside. Pointer events cover mouse, pen and touch alike.
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const go = (result: Result) => {
    countPilot("search." + result.kind);
    setOpen(false);
    setQuery("");
    const url = new URL(result.href, window.location.href);
    if (url.pathname === window.location.pathname && url.hash) {
      // A section or catalogue entry on this very page. Setting the hash
      // directly fires `hashchange`, which a client-side push does not --
      // and the catalogue listens for it to open the entry.
      window.location.hash = url.hash;
      return;
    }
    if (onExplore && !url.hash) {
      onExplore(url.pathname)
        .then((handled) => {
          if (!handled) router.push(result.href);
        })
        .catch(() => router.push(result.href));
      return;
    }
    router.push(result.href);
  };

  const submit = (keyboard: boolean) => {
    input.current?.focus();
    setOpen(true);
    if ((keyboard || !ambiguous) && active >= 0 && results[active]) {
      go(results[active]);
    } else if (index && trimmed && !results.length) {
      countPilot("search.empty");
    } else if (results.length) {
      setPrompt(
        `${note ?? "Several results match."} Use the arrow keys to choose, then press Enter.`,
      );
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    // A Devanagari input method uses Enter and the arrows to pick a
    // conjunct; those keystrokes belong to it, not to the list.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      // First press closes the list; a second clears what was typed.
      if (trimmed) event.preventDefault();
      if (open && trimmed) setOpen(false);
      else setQuery("");
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!results.length) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((a) =>
        a < 0
          ? step > 0
            ? 0
            : results.length - 1
          : (a + step + results.length) % results.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      submit(true);
    }
  };

  const home = size === "home";
  const large = home || size === "large";
  const showPanel = open && trimmed.length > 0;
  const showList = showPanel && results.length > 0;

  const announcement = !showPanel
    ? ""
    : prompt
      ? prompt
      : state === "error"
        ? "Search could not load. A Retry button follows the search box."
        : !index
          ? "Loading search…"
          : results.length === 0
            ? note
              ? note
              : `No results for ${trimmed}`
            : `${results.length} result${results.length === 1 ? "" : "s"}${
                results.length === MAX_RESULTS ? ", showing the closest matches" : ""
              }${note ? `. ${note}` : ""}`;

  return (
    <div
      ref={wrapper}
      className="relative"
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <label className="sr-only" htmlFor={`${listId}-input`}>
        Search DataNepal
      </label>
      <div className={home ? "home-search relative" : "relative"}>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className={`text-ink-faint pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 ${
            large ? "size-4" : "size-3.5"
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="6.8" cy="6.8" r="4.6" />
          <path d="M10.3 10.3 14 14" strokeLinecap="round" />
        </svg>
        {/*
          No outline-none: the site-wide :focus-visible outline is the focus
          indicator here too. A border-colour change alone was a thin
          substitute for it (datanepal-accessibility).
        */}
        <input
          ref={input}
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={showPanel ? `${listId}-list` : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            showList && active >= 0 ? `${listId}-opt-${active}` : undefined
          }
          aria-describedby={note && showPanel ? `${listId}-note` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          placeholder={placeholder}
          onFocus={() => {
            load();
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className={`border-line-strong bg-surface text-ink placeholder:text-ink-faint focus:border-brand w-full rounded-md border pr-3 ${
            large ? "py-3 pl-10 text-[15px]" : "py-1.5 pl-9 text-[13px]"
          }`}
        />
        {home && (
          <button type="button" aria-label="Search" onClick={() => submit(false)}>
            <span>Search</span>
            <span aria-hidden="true">→</span>
          </button>
        )}
      </div>

      {showPanel && (
        <div className="border-line bg-surface absolute right-0 z-50 mt-1.5 w-full min-w-[min(20rem,calc(100vw-2.5rem))] overflow-hidden rounded-md border shadow-lg">
          {note && results.length > 0 && (
            <p
              id={`${listId}-note`}
              className="text-ink-soft border-line border-b px-3 py-2 text-[12px]"
            >
              {note}
            </p>
          )}

          {/* The listbox stays in the DOM while the panel is open so
              aria-controls always points at something. */}
          <ul
            id={`${listId}-list`}
            role="listbox"
            aria-label="Search results"
            className="max-h-[min(24rem,60vh)] overflow-auto overscroll-contain"
          >
            {results.map((r, i) => (
              <li
                key={r.key}
                id={`${listId}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                // Keep focus in the input while pressing, so the list does not
                // close under the pointer; act on the click that follows,
                // which a touch tap delivers as reliably as a mouse.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(r)}
                className={`border-line cursor-pointer border-b px-3 py-2.5 last:border-b-0 ${
                  i === active ? "bg-selected" : ""
                }`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-ink min-w-0 text-[13px] font-medium">
                    {r.title}
                    {r.titleNe && (
                      <span className="text-ink-faint ne font-normal" lang="ne">
                        {" "}
                        {r.titleNe}
                      </span>
                    )}
                  </span>
                  {/* The type is what tells two Kathmandus apart, so it is
                      set as a label, not as faint metadata. */}
                  <span className="text-ink-soft shrink-0 text-[11px] font-medium">
                    {r.badge}
                  </span>
                </div>
                {r.sub && (
                  <div className="text-ink-faint mt-0.5 text-[12px]">{r.sub}</div>
                )}
              </li>
            ))}
          </ul>

          {state === "error" && (
            <div className="px-3 py-3 text-[13px]">
              <p className="text-ink-soft">Search could not load.</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                <button
                  type="button"
                  onClick={() => {
                    load();
                    input.current?.focus();
                  }}
                  className="text-link underline underline-offset-2"
                >
                  Retry
                </button>
                <Link href="/places/" className="text-link">
                  Browse all places
                </Link>
                <Link href="/datasets/" className="text-link">
                  Data catalogue
                </Link>
              </p>
            </div>
          )}

          {state !== "error" && !index && (
            <p className="text-ink-faint px-3 py-2.5 text-[13px]">Loading…</p>
          )}

          {index && results.length === 0 && (
            <div className="px-3 py-3 text-[13px]">
              <p className="text-ink-soft">
                {note ?? `Nothing found for “${trimmed}”.`}
              </p>
              <p className="text-ink-faint mt-1.5">
                Browse <Link href="/places/">all places</Link>,{" "}
                <Link href="/indicators/">topics and indicators</Link> or the{" "}
                <Link href="/datasets/">data catalogue</Link>.
              </p>
            </div>
          )}
        </div>
      )}

      {/*
        The listbox above is visual feedback. Someone not looking at it gets
        nothing from results appearing, changing, or emptying out -- the input
        just goes quiet. Announce the count instead, politely, so it waits for
        a pause in typing rather than interrupting every keystroke.
      */}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {examples && examples.length > 0 && (home || !showPanel) && (
        <p
          className={home ? "home-examples" : "text-ink-faint mt-2.5 text-[12px]"}
          style={showPanel ? { visibility: "hidden" } : undefined}
        >
          Try{" "}
          {examples.map((ex, i) => (
            <span key={ex}>
              {!home && i > 0 && ", "}
              <button
                type="button"
                onClick={() => {
                  setQuery(ex);
                  setOpen(true);
                  input.current?.focus();
                }}
                className="text-link underline underline-offset-2"
              >
                {ex}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
