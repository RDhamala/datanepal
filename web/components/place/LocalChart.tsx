"use client";

import { SourceLink } from "@/components/kit/SourceLink";
import { countPilot } from "@/lib/pilot";
import { useEffect, useRef, useState } from "react";
import Link from "@/components/kit/Link";
import { useProfileLinks } from "@/components/kit/PlaceNav";
import type { ConstituencyResult } from "@/lib/data";
import type { ChildGroup } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { scriptAttrs } from "@/lib/lang";
import {
  difference,
  peersForPlace,
  peerLabel,
  profileName,
  rate,
  homes,
  people,
  measures,
  type Measure,
  type ProfileRow,
} from "@/lib/profile-measures";
import {
  directory,
  sections,
  forMeasure,
  headline,
  labels,
  type Indicator,
  type Topic,
  type Breakdown,
} from "@/lib/profile-directory";
import { LocalRankings, MeasurePicker, type Local } from "./LocalRankings";
import { ProfileTables } from "./ProfileTables";

/* Page sections this chart already covers, or that are not topics. The rest,
   whichever dataset brings them, are linked from it. */
const DRAWN_ABOVE = [
  "overview",
  "population",
  "education",
  "households",
  "work",
  "abroad",
  "wards",
  "places",
  "sources",
];

function PeerPicker({
  place,
  peer,
  onChange,
}: {
  place: ProfileRow;
  peer: ProfileRow | null;
  onChange: (p: ProfileRow | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const options = peersForPlace(rows, place, query);
  async function open() {
    setLimit(30);
    setQuery("");
    setFailed(false);
    dialog.current?.showModal();
    search.current?.focus();
    if (rows.length) return;
    try {
      const { default: index } = await import("@/generated/profile-measures.json");
      setRows(index);
    } catch {
      setFailed(true);
    }
  }
  function select(row: ProfileRow | null) {
    onChange(row);
    dialog.current?.close();
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div className="lp-peer">
      <button ref={trigger} type="button" aria-haspopup="dialog" onClick={open}>
        {peer ? "Change comparison" : "Compare places"}
      </button>
      {peer && (
        <button type="button" onClick={() => select(null)}>
          Reset
        </button>
      )}
      <dialog ref={dialog} aria-labelledby="peer-title">
        <div className="lp-search">
          <div>
            <h3 id="peer-title">Compare with {profileName(place)}</h3>
            <button
              type="button"
              aria-label="Close comparison"
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </div>
          <input
            ref={search}
            type="search"
            value={query}
            aria-label="Find a place to compare"
            placeholder={
              place.level === 2 ? "Search districts" : "Search local governments"
            }
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(30);
            }}
          />
          <p role="status">
            {failed
              ? "Could not load comparisons. Close and try again."
              : !rows.length
                ? "Loading places…"
                : options.length
                  ? options.length + " matches"
                  : "No matches. Try another name."}
          </p>
        </div>
        {options.slice(0, limit).map((r) => (
          <button
            className="lp-option"
            type="button"
            key={r.id}
            onClick={() => select(r)}
          >
            {peerLabel(r)}
            {r.ne && (
              <span className="ne" lang="ne">
                {r.ne}
              </span>
            )}
          </button>
        ))}
        {options.length > limit && (
          <button
            className="lp-option"
            type="button"
            onClick={() => setLimit((n) => n + 30)}
          >
            Show more places
          </button>
        )}
      </dialog>
    </div>
  );
}

const views = ["Overview", "Indicators", "Map", "Compare"] as const;
type View = (typeof views)[number];
type Filter = Topic | "All" | "Elections";
const topics: Filter[] = ["All", ...(Object.keys(sections) as Topic[]), "Elections"];
type Seat = Pick<
  ConstituencyResult,
  "name" | "winner" | "runnerUp" | "margin" | "totalVotes"
>;

function Elections({
  seats,
  district,
  local,
}: {
  seats: Seat[];
  district: ProfileRow;
  local: boolean;
}) {
  return (
    <section>
      <div className="lp-heading">
        <h2>House elections · {district.name}</h2>
        <span>ECN · 2026</span>
      </div>
      <p className="lp-context">
        {local ? "District results only. " : ""}Local voter counts unavailable.
      </p>
      {!seats.length && <p>Constituency results unavailable.</p>}
      {seats.map((s) => (
        <div key={s.name} className="lp-seat">
          <h3>{s.name}</h3>
          <p>
            Winning party ·{" "}
            <strong {...scriptAttrs(s.winner.party)}>{s.winner.party}</strong> ·{" "}
            {formatNumber(s.winner.votes)} votes
          </p>
          {s.runnerUp && (
            <p>
              Runner-up ·{" "}
              <span {...scriptAttrs(s.runnerUp.party)}>{s.runnerUp.party}</span> ·{" "}
              {formatNumber(s.runnerUp.votes)} votes
            </p>
          )}
          <p>
            {formatNumber(s.totalVotes)} votes counted · Margin {formatNumber(s.margin)}
          </p>
        </div>
      ))}
      <SourceLink dataset="ecn-hor-2026">Election Commission Nepal</SourceLink> · No
      open licence stated
    </section>
  );
}

function Comparison({ places, measure }: { places: ProfileRow[]; measure: Measure }) {
  const [place, reference] = places;
  const [count, total] = place.values[measure];
  return (
    <div className="lp-comparison">
      <h3>
        {place.name} · {labels[measure][0]}
      </h3>
      <details className="lp-definition">
        <summary>
          {formatNumber(count)} of {formatNumber(total)} · {labels[measure][1]}
        </summary>
        <p>
          {formatNumber(count)} of {formatNumber(total)} {labels[measure][2]}.
        </p>
      </details>
      {places.map((r, index) => {
        const n = rate(r, measure);
        return (
          <div className="lp-bar" data-current={index === 0} key={r.id}>
            <span>
              {r.level === place.level && index > 0 ? peerLabel(r) : profileName(r)}
            </span>
            <span className="lp-track" aria-hidden="true">
              <i style={{ width: n + "%" }} />
            </span>
            <strong>{n.toFixed(1)}%</strong>
          </div>
        );
      })}
      {place.level !== 0 && (
        <p>
          {difference(
            rate(place, measure),
            rate(reference, measure),
            reference.level === place.level
              ? peerLabel(reference)
              : profileName(reference),
          )}
        </p>
      )}
    </div>
  );
}

function focusPanel(id: string) {
  requestAnimationFrame(() => {
    const panel = document.getElementById(id);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  });
}

export function LocalChart({
  place,
  parent,
  nepal,
  locals,
  map,
  seats,
  tables,
  ranks,
  children,
  compareHref,
  regional,
}: {
  place: ProfileRow;
  parent: ProfileRow;
  nepal: ProfileRow;
  locals: Local[];
  map: ChildGroup["map"];
  seats: Seat[];
  tables: Breakdown[];
  /** "31st highest of 77" and "districts", per measure, computed at build time. */
  ranks: Partial<Record<Measure, { short: string; kind: string }>>;
  children: React.ReactNode;
  compareHref: string;
  regional?: {
    population: number;
    households: number;
    noun: string;
    topics: { id: string; label: string }[];
  };
}) {
  useProfileLinks(true);
  const header = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const head = header.current;
    if (!head || !("IntersectionObserver" in window)) return;
    // Show the place only as the profile navigation reaches the masthead.
    const observer = new IntersectionObserver(
      ([entry]) => setPinned(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: "-86px 0px 0px" },
    );
    observer.observe(head);
    return () => observer.disconnect();
  }, []);
  const [view, setView] = useState<View>("Overview");
  const [mapOpen, setMapOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [peer, setPeer] = useState<ProfileRow | null>(null);
  const [measure, setMeasure] = useState<Measure>("literacy");
  const [stat, setStat] = useState("");
  const local = place.level === 3;
  const district = local ? parent : place;
  const reference = local ? parent : nepal;
  const country = place.level === 0;
  const group = country
    ? [place, ...locals.map((p) => p.profile)]
    : regional
      ? [place, nepal]
      : [place, parent, nepal];
  const actual = (id: string) =>
    tables.find((t) => t.id === id && t.status === "actual")!.rows[0].all;
  const population = regional?.population ?? actual("population"),
    householdCount = regional?.households ?? actual("households");
  const name = profileName(place);
  const tablePlace = local ? name + ", " + profileName(parent) : name;
  const census = (
    <>
      NSO · <time dateTime="2021">2021 census</time>
    </>
  );
  const results = directory.filter(
    (i) =>
      (filter === "All" || i.topic === filter) &&
      [i.title, i.subtitle, i.topic, i.id, i.measure && labels[i.measure][0]]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  // The view and the measure live in the query string, so Back, refresh and
  // a shared link return to what the reader was looking at (audit F8).
  useEffect(() => {
    function read() {
      const q = new URLSearchParams(window.location.search);
      const v = views.find((x) => x.toLowerCase() === q.get("view"));
      const next = v ?? "Overview";
      setView(regional && next !== "Indicators" ? "Overview" : next);
      const match = measures.find((k) => k === q.get("measure"));
      if (match) {
        setMeasure(match);
        if (window.location.hash === "#profile-metrics") setDetail(match);
      }
    }
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [regional]);
  // Regional maps keep their existing shareable section URL.
  useEffect(() => {
    if (!regional) return;
    function syncMap() {
      setMapOpen(window.location.hash === "#places");
    }
    syncMap();
    window.addEventListener("hashchange", syncMap);
    return () => window.removeEventListener("hashchange", syncMap);
  }, [regional]);
  const urlReady = useRef(false);
  useEffect(() => {
    // Skip the first render, before read() has applied the URL.
    if (!urlReady.current) {
      urlReady.current = true;
      return;
    }
    const q = new URLSearchParams(window.location.search);
    if (q.get("measure") === measure) return;
    q.set("measure", measure);
    window.history.replaceState(
      window.history.state,
      "",
      `?${q}${window.location.hash}`,
    );
  }, [measure]);

  // A ranking link can request a detail before its panel exists. Wait for
  // React to mount it before moving focus below the sticky navigation.
  useEffect(() => {
    if (detail) focusPanel("lp-breakdown");
  }, [detail]);

  function change(next: View, topic: Filter = "All", open: string | null = null) {
    if (regional && (next === "Map" || next === "Compare")) {
      countPilot("view." + next);
      window.location.assign(next === "Map" ? "#places" : compareHref);
      return;
    }
    if (document.querySelector(".lp-panels :target")) {
      window.location.hash = "profile-metrics";
    }
    setQuery("");
    setDetail(open);
    if (next !== view) {
      countPilot("view." + next);
      const q = new URLSearchParams(window.location.search);
      if (next === "Overview") q.delete("view");
      else q.set("view", next.toLowerCase());
      const search = q.toString();
      window.history.pushState(
        window.history.state,
        "",
        `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
      );
    }
    setView(next);
    setFilter(topic);
    setTopicsOpen(false);
    setStat("");
    if (!open) focusPanel("profile-metrics");
  }
  function closeDetail() {
    const origin = document.querySelector<HTMLButtonElement>(
      '.lp-card[aria-expanded="true"], .lp-entry[aria-expanded="true"]',
    );
    setDetail(null);
    if (origin) {
      origin.focus({ preventScroll: true });
      origin.scrollIntoView({ block: "center" });
    } else focusPanel("profile-metrics");
  }
  const dismiss = (
    <button className="lp-close" aria-label="Close details" onClick={closeDetail}>
      ×
    </button>
  );
  function toggle(id: string) {
    const next = id === detail ? null : id;
    if (next) {
      const item = directory.find((i) => i.id === next || i.measure === next);
      if (item) countPilot("indicator." + item.id);
    }
    setDetail(next);
  }
  function full(item: Indicator) {
    return <ProfileTables item={item} tables={tables} />;
  }
  function tools(key: Measure) {
    if (regional) {
      return (
        <div className="lp-links">
          <a href={`#${sections[forMeasure(key).topic]}`}>Topic charts</a>
          <a href="#subplaces">Browse {regional.noun}</a>
          <Link href={compareHref}>Compare places</Link>
        </div>
      );
    }
    return (
      <div className="lp-links">
        <button
          onClick={() =>
            change("Indicators", forMeasure(key).topic, forMeasure(key).id)
          }
        >
          Full table
        </button>
        <a href={`#${sections[forMeasure(key).topic]}`}>Topic charts</a>
        <button
          onClick={() => {
            setMeasure(key);
            focusPanel("local-list");
          }}
        >
          Local rankings
        </button>
        <button
          onClick={() => {
            setMeasure(key);
            change("Map");
          }}
        >
          View map
        </button>
        <button
          onClick={() => {
            setMeasure(key);
            change("Compare");
          }}
        >
          Compare places
        </button>
      </div>
    );
  }
  function overviewSet(title: string, keys: readonly Measure[]) {
    const selected = keys.find((k) => detail === k);
    return (
      <section>
        <div className="lp-heading">
          <h2>{title}</h2>
          <span>{census}</span>
        </div>
        <div className="lp-columns" aria-hidden="true">
          <span>Indicator</span>
          <span>{place.name}</span>
          <span />
          {!country && <span>{reference.name}</span>}
          {!country && (
            <span>{local ? "Local" : regional ? "Province" : "District"} rank</span>
          )}
        </div>
        <div className="lp-cards" data-count={keys.length}>
          {keys.map((k) => {
            const n = rate(place, k),
              bench = rate(reference, k);
            return (
              <button
                className="lp-card"
                data-measure={k}
                key={k}
                aria-expanded={detail === k}
                onClick={() => {
                  setMeasure(k);
                  toggle(k);
                }}
              >
                <span>{labels[k][0]}</span>
                <strong>{n.toFixed(1)}%</strong>
                {keys === people && <small>{labels[k][1]}</small>}
                <span className="lp-track" aria-hidden="true">
                  <i style={{ width: n + "%" }} />
                  {!country && (
                    <b
                      style={{ left: `clamp(0px, calc(${bench}% - 1px), 100% - 2px)` }}
                    />
                  )}
                </span>
                {!country && (
                  <span className="lp-notes">
                    <small className="lp-bench">
                      <span>{reference.name} </span>
                      {bench.toFixed(1)}%
                    </small>
                    {ranks[k] && (
                      <small className="lp-rank">
                        {ranks[k].short}
                        <span className="lp-rank-kind">
                          {" "}
                          {local
                            ? `local governments in ${parent.name}`
                            : ranks[k].kind}
                        </span>
                      </small>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {selected && (
          <div id="lp-breakdown" tabIndex={-1}>
            {dismiss}
            <Comparison places={group} measure={selected} />
            {!country && (
              <p className="lp-context">
                Rank 1 is the highest share among{" "}
                {local ? `local governments in ${parent.name}` : ranks[selected]?.kind}.
                Ties use unrounded values.
              </p>
            )}
            {tools(selected)}
            <a href="#sources">{census}</a>
          </div>
        )}
      </section>
    );
  }
  const currentView = mapOpen ? "Map" : view;
  const rankings = { locals, place, district, measure, onChange: setMeasure };
  const finances = directory.filter((i) => i.topic === "Budget");
  const selectedBudget = finances.find((i) => i.id === detail);
  const active = measures.find((m) => m === detail);
  return (
    <>
      <section ref={header} className="lp-head" aria-label="Place overview">
        {children}
        <div className="lp-stats">
          <div className="lp-line">
            <span>2021 census</span>
            <button
              onClick={() => {
                change("Overview");
                focusPanel(regional ? "subplaces" : "local-list");
              }}
            >
              {local ? (
                <>
                  <span className="lp-local-label">
                    All {locals.length} in {parent.name}
                  </span>
                  <span className="lp-district-label">
                    {locals.length} local governments
                  </span>
                </>
              ) : (
                <>
                  {locals.length} {regional?.noun ?? "local governments"}
                </>
              )}{" "}
              ↓
            </button>
          </div>
          <div className="place-facts">
            {[
              ["Population", formatNumber(population)],
              ["Households", formatNumber(householdCount)],
              ["Avg. household size", (population / householdCount).toFixed(2)],
            ].map(([title, value]) => (
              <button
                key={title}
                aria-label={title + " " + value}
                aria-expanded={stat === title}
                onClick={() => setStat(stat === title ? "" : title)}
              >
                <strong>{value}</strong>
                <span>
                  {title === "Avg. household size" ? (
                    <>
                      <b className="lp-average">Avg. household size</b>
                      <b className="lp-size">Household size</b>
                    </>
                  ) : (
                    title
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
        {stat && (
          <div className="lp-stat-detail">
            <h3>{stat} · 2021 census</h3>
            {stat === "Avg. household size" && (
              <p>
                {formatNumber(population)} residents ÷ {formatNumber(householdCount)}{" "}
                households = {(population / householdCount).toFixed(2)} people per
                household.
              </p>
            )}
            <p>
              {local
                ? "Private households only."
                : "Includes people and households in institutions."}
            </p>
            <div className="lp-links">
              {!regional && (
                <button
                  onClick={() =>
                    change(
                      "Indicators",
                      stat === "Population" ? "Population" : "Households",
                      stat === "Population"
                        ? "population"
                        : stat === "Households"
                          ? "households"
                          : "households_by_size",
                    )
                  }
                >
                  View breakdown
                </button>
              )}
              <a href={stat === "Population" ? "#population" : "#households"}>Charts</a>
              <a href="#sources">{census}</a>
            </div>
          </div>
        )}
      </section>
      <nav aria-label="Profile views" className="lp-views">
        {pinned && (
          <span className="lp-pin" title={tablePlace}>
            {name}
          </span>
        )}
        {views.map((v, j) => (
          <button key={v} aria-pressed={currentView === v} onClick={() => change(v)}>
            {j > 0 && (
              <svg
                viewBox="0 0 24 24"
                width="17"
                height="17"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path
                  d={
                    [
                      "",
                      "M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z",
                      "M2 5L9 2L15 5L22 2V19L15 22L9 19L2 22ZM9 2V19M15 5V22",
                      "M2 7H21L16 2M22 17H3L8 22",
                    ][j]
                  }
                />
              </svg>
            )}
            {v}
            {!regional && v === "Indicators" && <small>{directory.length}</small>}
          </button>
        ))}
      </nav>
      <div id="profile-metrics" tabIndex={-1}>
        {regional && view === "Indicators" && (
          <section>
            <div className="lp-heading">
              <h2>Indicators by topic</h2>
              <a href="#sources">Sources</a>
            </div>
            <div className="lp-directory">
              {regional.topics.map((t) => (
                <a key={t.id} href={`#${t.id}`}>
                  {t.label}
                  <span aria-hidden="true">›</span>
                </a>
              ))}
            </div>
            <Link href="/indicators/">All indicators and coverage →</Link>
          </section>
        )}
        {!regional && view === "Indicators" && (
          <>
            <button
              type="button"
              className="lp-topic-toggle"
              aria-expanded={topicsOpen}
              aria-controls="profile-topics"
              onClick={() => setTopicsOpen(!topicsOpen)}
            >
              {filter === "All" ? "Filter by topic" : filter}{" "}
              <span aria-hidden="true">{topicsOpen ? "−" : "+"}</span>
            </button>
            <nav
              id="profile-topics"
              aria-label="Indicator topics"
              className="lp-topics"
              data-open={topicsOpen}
            >
              {topics.map((t) => (
                <button
                  key={t}
                  aria-pressed={filter === t}
                  onClick={() => change("Indicators", t)}
                >
                  {t}
                  {t !== "Elections" && (
                    <small>
                      {t === "All"
                        ? directory.length
                        : directory.filter((i) => i.topic === t).length}
                    </small>
                  )}
                </button>
              ))}
            </nav>
          </>
        )}
        {view === "Overview" && (
          <>
            {regional && (
              <nav id="subplaces" aria-labelledby="subplaces-heading" tabIndex={-1}>
                <h2 id="subplaces-heading">
                  {country ? "Provinces" : `Districts in ${place.name}`}
                </h2>
                <ul>
                  {[...locals]
                    .sort((a, b) => a.profile.name.localeCompare(b.profile.name, "en"))
                    .map((p) => (
                      <li key={p.profile.id}>
                        <Link href={p.href}>
                          {p.profile.name}
                          <span aria-hidden="true">›</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              </nav>
            )}
            {overviewSet("People", people)}
            {overviewSet("Private households", homes)}
            {(active === "female" || active === "male") && (
              <div id="lp-breakdown" tabIndex={-1}>
                {dismiss}
                <Comparison places={group} measure={active} />
                {tools(active)}
              </div>
            )}
            {regional ? (
              <div className="lp-links">
                {regional.topics
                  .filter((t) => !DRAWN_ABOVE.includes(t.id))
                  .map((t) => (
                    <a key={t.id} href={`#${t.id}`}>
                      {t.label} →
                    </a>
                  ))}
              </div>
            ) : (
              <>
                <section>
                  <div className="lp-heading">
                    <h2>Local finances</h2>
                    <span>
                      {local ? "Rupees" : locals.length + " local governments"}
                    </span>
                  </div>
                  <div className="lp-cards" data-count="2">
                    {finances.map((i) => {
                      const { value, caption } = headline(i, tables, place);
                      return (
                        <button
                          className="lp-card"
                          key={i.id}
                          aria-expanded={detail === i.id}
                          onClick={() => toggle(i.id)}
                        >
                          <span>{i.title}</span>
                          <strong>{value}</strong>
                          <small>{caption}</small>
                        </button>
                      );
                    })}
                  </div>
                  {selectedBudget && (
                    <div id="lp-breakdown" tabIndex={-1}>
                      {dismiss}
                      <h3>{selectedBudget.title}</h3>
                      {full(selectedBudget)}
                    </div>
                  )}
                </section>
                <LocalRankings {...rankings} />
              </>
            )}
          </>
        )}
        {!regional &&
          view === "Indicators" &&
          (filter === "Elections" ? (
            <Elections seats={seats} district={district} local={local} />
          ) : (
            <>
              <div className="lp-line lp-filters">
                <h2>{filter === "All" ? "Indicators for this place" : filter}</h2>
                <input
                  type="search"
                  aria-label={`Find ${directory.length} local indicators`}
                  placeholder={`Find ${directory.length} local indicators`}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value.trim()) setFilter("All");
                    setDetail(null);
                  }}
                />
                <button
                  className="lp-compact"
                  aria-pressed={compact}
                  onClick={() => setCompact(!compact)}
                >
                  Compact
                </button>
              </div>
              <div role="status" className="lp-results">
                {query.trim() && (
                  <>
                    {results.length
                      ? results.length + " of " + directory.length + " indicators"
                      : "No matching indicators."}
                    <button onClick={() => change("Indicators")}>Clear</button>
                  </>
                )}
              </div>
              {topics.map((t) => {
                const items = results.filter((i) => i.topic === t);
                if (!items.length) return null;
                return (
                  <section key={t}>
                    <div className="lp-heading">
                      {filter === "All" && <h3>{t}</h3>}
                      <span>{t === "Budget" ? "MoF · FCGO" : census}</span>
                      <a
                        className="lp-charts-link"
                        href={`#${sections[items[0].topic]}`}
                        aria-label={`${t} charts`}
                      >
                        Charts
                      </a>
                    </div>
                    {items.map((i) => {
                      const { value, caption } = headline(i, tables, place);
                      return (
                        <div key={i.id}>
                          <button
                            className="lp-entry"
                            data-compact={compact}
                            aria-expanded={detail === i.id}
                            onClick={() => toggle(i.id)}
                          >
                            <span>
                              {i.title}
                              <small>{caption}</small>
                            </span>
                            <strong>{value}</strong>
                          </button>
                          {detail === i.id && (
                            <div id="lp-breakdown" tabIndex={-1}>
                              {dismiss}
                              {!i.measure && <h3>{i.title}</h3>}
                              {i.measure && (
                                <Comparison places={group} measure={i.measure} />
                              )}
                              {full(i)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </>
          ))}
        {view === "Map" && (
          <>
            {!map && <p>Map unavailable. Local rankings are shown below.</p>}
            <LocalRankings {...rankings} map={map} />
          </>
        )}
        {view === "Compare" && (
          <>
            <div className="lp-heading">
              <h2>Compare places</h2>
              <span>{census}</span>
            </div>
            <div className="lp-line lp-filters">
              <MeasurePicker value={measure} onChange={setMeasure} />
              <PeerPicker place={place} peer={peer} onChange={setPeer} />
            </div>
            <Comparison
              places={peer ? [place, peer, parent, nepal] : group}
              measure={measure}
            />
            <div className="lp-links">
              <Link href={compareHref}>Compare more indicators →</Link>
              <a href="#sources">Sources and coverage</a>
            </div>
          </>
        )}
      </div>
    </>
  );
}
