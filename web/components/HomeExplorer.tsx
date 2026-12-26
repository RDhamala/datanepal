"use client";

import { SourceLink } from "@/components/kit/SourceLink";
import { useEffect, useState, useRef } from "react";
import type { Distribution } from "@/lib/data";
import dynamic from "next/dynamic";
import Link from "@/components/kit/Link";
import { colors, Seats } from "./reader/Seats";
import { districtFile, ReaderCharts } from "./reader/ReaderCharts";
import { populationChange } from "./reader/views";
import { Search } from "@/components/Search";
import { CountryMap, useFit } from "@/components/Atlas";
import {
  byName as alphabetical,
  census,
  censusStory,
  display,
  fiscalStories,
  leadWith,
  number,
  povertyStory,
  type Latest,
  type Place,
  type Story,
} from "@/lib/place-stories";
import { groupTopics, peopleIn } from "@/lib/group-topics";
import { leadIds, leadOf, type Leads } from "@/lib/leads";
import places from "@/generated/home.json";
import type { LocalLayout } from "@/lib/local-labels";
import type { Shape } from "./LocalMap";
import { MobileFigures } from "./MobileExplorer";

/** One district's local governments with their outlines, from build-explorer. */
export type Nearby = {
  places: Place[];
  shapes: Record<string, Shape>;
  /** Where the names go, in the district a page is served with. */
  starts?: Record<number, LocalLayout | undefined>;
};
type Props = {
  initial?: Place;
  /** The starting district's local governments, when the page opens inside one. */
  nearby?: Nearby;
  election: Distribution;
  series: Story[];
  /** Nepal's latest monthly inflation, which its inflation figure leads with. */
  inflation?: Latest;
};

// Loaded when opened: the homepage has little JavaScript budget left.
const RankedGroups = dynamic(() =>
  import("./RankedGroups").then((m) => m.RankedGroups),
);
const LocalMap = dynamic(() => import("./LocalMap").then((m) => m.LocalMap));
const PlaceSheet = dynamic(() => import("./PlaceSheet").then((m) => m.PlaceSheet));
const levels = ["National", "Province", "District", "Local government"];
const nepal = places.find((p) => p.level === 0)!;
const districts = places.filter((p) => p.level === 2).sort(alphabetical);
const districtOf = (p: Place) =>
  p.level === 2 ? p.id : p.level === 3 ? p.parent! : "";
const provinces = places.filter((p) => p.level === 1).sort(alphabetical);
const byId = new Map(places.map((p) => [p.id, p]));
const href = (p: Place) => (p.level ? "/np/" + p.path + "/" : "/np/");
const indicator = (id: string) => "/indicators/" + id.replaceAll("_", "-") + "/";

function electionStory(e: Distribution): Story {
  const total = e.members.reduce((sum, m) => sum + m.value, 0);
  return {
    id: e.indicatorId,
    title: "Constituency seats",
    topic: "Elections",
    text: String(total),
    period: String(e.period),
    status: "Result",
    source: "Election Commission Nepal",
    url: "https://result.election.gov.np/",
    dataset: "ecn-hor-2026",
    points: [],
    note: e.members[0].name + " won " + e.members[0].value + " of " + total + ".",
  };
}

const archive = "https://www.nsonepal.gov.np/content/7695/7695-population-2011/";

function Reader({
  story,
  place,
  index,
  election,
  siblings,
  pick,
  tab,
  setTab,
}: {
  story: Story;
  place: Place;
  index: number;
  election: Distribution;
  siblings: Place[];
  pick: (p: Place) => void;
  tab: string;
  setTab: (id: string) => void;
}) {
  const [table, setTable] = useState(false);
  const [message, setMessage] = useState("");
  const seats = story.id === election.indicatorId && place.level === 0;
  const groups = groupTopics.find((t) => t.id === story.id);
  // "142 per 100,000 live births": the number is the figure, the unit is not.
  const [, amount, unit] = story.text.match(/^([\d.,]+)(?: (.+))?$/) ?? [, story.text];
  async function copy(cite: boolean, share = false) {
    try {
      const url = window.location.href.split("#")[0] + "#indicators";
      const citation = [
        place.name,
        story.title,
        story.text,
        story.period,
        story.status,
        story.basis,
        story.secondary,
        story.source,
        story.url,
        ...(story.id === "population" && index >= 0 && story.points.length === 2
          ? [populationChange(place), story.note]
          : []),
        ...(index >= 0 && story.points.length > 1
          ? ["2011: " + story.points[0].text, archive]
          : []),
        "via DataNepal",
        url,
      ]
        .filter(Boolean)
        .join(" · ");
      if (share && navigator.share) {
        await navigator.share({ title: story.title, text: citation });
        return;
      }
      await navigator.clipboard.writeText(cite ? citation : url);
      setMessage(cite ? "Citation copied" : "Link copied");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setMessage("Copy the address from your browser to share this view.");
    }
  }
  return (
    <article className="dn-reader" aria-live="polite">
      <div className="dn-kicker">
        {story.topic} / {place.name}
      </div>
      <h3>
        {story.id === election.indicatorId
          ? "Who won the constituency seats?"
          : story.title}
      </h3>
      {!seats && (
        <strong className="dn-figure">
          {amount}
          {unit && <small> {unit}</small>}
        </strong>
      )}
      {seats && <p>{story.note}</p>}
      <small>
        {story.period}
        {/* A census count or rate says so itself. Estimates, provisional
            figures and allocations have to be told apart. */}
        {!["Count", "Rate"].includes(story.status) && " · " + story.status}
        {story.basis && " · " + story.basis}
      </small>
      {story.secondary && <small>{story.secondary}</small>}
      {!seats && story.note && <p>{story.note}</p>}
      {seats ? (
        <>
          <div className="dn-between dn-rule">
            <span>Direct seats by party</span>
            <button onClick={() => setTable(!table)}>
              Show as {table ? "chart" : "table"}
            </button>
          </div>
          <div className="dn-chart">
            <Seats e={election} table={table} />
            <p className="dn-note">Proportional seats are not included.</p>
          </div>
        </>
      ) : groups ? (
        <>
          <div className="dn-between dn-rule">
            <span>Largest first</span>
            <button onClick={() => setTable(!table)}>
              Show as {table ? "chart" : "table"}
            </button>
          </div>
          <RankedGroups topic={groups} place={place} nepal={nepal} table={table} />
        </>
      ) : (
        <ReaderCharts
          story={story}
          place={place}
          index={index}
          nepal={nepal}
          parent={place.parent ? byId.get(place.parent) : undefined}
          provinces={provinces}
          districts={districts}
          siblings={siblings}
          pick={pick}
          colors={colors}
          tab={tab}
          setTab={setTab}
        />
      )}
      <div className="dn-between dn-rule">
        <SourceLink dataset={story.dataset}>{story.source}</SourceLink>
        <a
          className="dn-cta"
          data-main
          href={
            story.href ?? indicator(story.id === "age_sex" ? "population" : story.id)
          }
        >
          Explore {inSentence(story.title)}
        </a>
      </div>
      <div className="dn-tools">
        <button onClick={() => copy(false)}>Copy link</button>
        <button onClick={() => copy(true)}>Copy citation</button>
        <button className="dn-share" onClick={() => copy(true, true)}>
          Share
        </button>
        <span role="status">{message}</span>
      </div>
    </article>
  );
}

/** "Explore literacy rate", but "Explore GDP": what follows a comma or bracket is
    already in the heading above, and would wrap the button on a phone. */
const inSentence = (title: string) =>
  title
    .replace(/(,| \().*/, "")
    .replace("Abroad for paid work", "Paid work abroad")
    .replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());

const groups = [
  "Overview",
  "Census",
  "Population",
  "Education",
  "Health",
  "Migration",
  "Economy",
];
const overview = [
  "population",
  "literacy_rate",
  "gdp_current_npr",
  "cpi_inflation_fiscal_year",
  "gdp_per_capita_usd",
  "life_expectancy_at_birth",
  "households",
  "absent_population_abroad",
  "poverty_rate",
  "remittances_percent_gdp",
  "hor_fptp_seats_won",
  "age_sex",
];
const isCensus = (s: Story) =>
  s.id === "age_sex" ||
  groupTopics.some((t) => t.id === s.id) ||
  s.id === "population_by_education_level" ||
  census.some(([id, title]) => id === s.id && title === s.title);
const keyOf = (s: Story) =>
  s.id === "literate_population" ? s.id + "-" + s.title : s.id;
function available(
  place: Place,
  series: Story[],
  election: Distribution,
  inflation?: Latest,
) {
  // Rank the finished stories without changing the census value array indices.
  const base = census.map((_, i) => censusStory(place, i));
  const population = base.find((s) => s.id === "population")!;
  const ordered = [population, ...base.filter((s) => s !== population)];
  ordered.splice(4, 0, {
    ...population,
    id: "age_sex",
    title: "Age and sex",
    note: "Residents by sex and five-year age group.",
    points: population.points.slice(-1),
  });
  // After the headline census figures, before the housing measures.
  ordered.splice(
    ordered.findIndex((s) => s.id === "households_by_drinking_water"),
    0,
    ...groupTopics.map((t) => ({
      ...population,
      id: t.id,
      title: t.title,
      ...(t.topic && { topic: t.topic }),
      text:
        number.format(peopleIn(t, place)) + (t.total === "children" ? " children" : ""),
      note: t.note,
      points: population.points.slice(-1),
    })),
  );
  ordered.push({
    ...population,
    id: "population_by_education_level",
    title: "Education level",
    topic: "Education",
    note: "The highest level people have completed.",
    basis: undefined,
    text: number.format(place.education),
    points: [],
  });
  // Monthly inflation is published for Nepal only, so only Nepal leads with it.
  const fiscal = [povertyStory(place), ...fiscalStories(place)].map((s) =>
    s.id === "cpi_inflation_fiscal_year" && inflation && place.level === 0
      ? leadWith(s, inflation)
      : s,
  );
  // Constituencies do not follow municipal boundaries, so results stop here.
  const seats: Story[] =
    place.seats && place.level > 0
      ? [
          {
            ...electionStory(election),
            text: place.seats + (place.seats === 1 ? " seat" : " seats"),
            note: "Direct seats in " + place.name + ".",
          },
        ]
      : [];
  return place.level
    ? [...ordered, ...fiscal, ...seats]
    : [electionStory(election), ...ordered, ...fiscal, ...series];
}

export function HomeExplorer({
  election,
  series,
  inflation,
  initial = nepal,
  nearby,
}: Props) {
  const [place, setPlace] = useState(initial);
  const [phone, setPhone] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [candidate, setCandidate] = useState<Place>();
  useEffect(() => {
    const media = window.matchMedia("(max-width: 719px)");
    function resize() {
      setPhone(media.matches);
      setCandidate(undefined);
      setExpanded(false);
    }
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  // Local governments arrive a district at a time. Only the list of every
  // place needs all 753.
  const [near, setNear] = useState<Record<string, Nearby>>(
    nearby ? { [districtOf(initial)]: nearby } : {},
  );
  const [everyLocal, setEveryLocal] = useState<Place[]>([]);
  const [failed, setFailed] = useState(false);
  const [leads, setLeads] = useState<Leads[]>([]);
  const [hover, setHover] = useState<Place>();
  const [topic, setTopic] = useState("Overview");
  const [key, setKeyOnly] = useState("");
  const [tab, setTab] = useState("");
  const [restored, setRestored] = useState(false);
  const [zoom, setZoom] = useState(1);
  // A new indicator opens on its own first view. A new place keeps the view.
  function setKey(next: string) {
    if (next !== key) setTab("");
    setKeyOnly(next);
  }
  const [more, setMore] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const stories = available(place, series, election, inflation);
  const tabs = Array.from(new Set([...groups, ...stories.map((s) => s.topic)])).filter(
    (t) => t === "Overview" || t === "Census" || stories.some((s) => s.topic === t),
  );
  const highlights = overview.flatMap((id) => stories.filter((s) => s.id === id));
  function options(group: string) {
    if (group === "Overview") return highlights;
    if (group === "Census") return stories.filter(isCensus);
    return stories.filter((s) => s.topic === group);
  }
  const shown = options(topic);
  const story = shown.find((s) => keyOf(s) === key) ?? shown[0];
  const index = census.findIndex((c) => c[1] === story.title && c[0] === story.id);
  const ages = story.id === "age_sex" || index === 5;
  const district =
    place.level === 3
      ? byId.get(place.parent!)!
      : place.level === 2
        ? place
        : undefined;
  const province = district
    ? byId.get(district.parent!)
    : place.level === 1
      ? place
      : undefined;
  const crumbs = [
    nepal,
    province,
    district,
    place.level === 3 ? place : undefined,
  ].filter((p): p is Place => !!p);
  const around = district && near[district.id];
  const choices = [...(around?.places ?? [])].sort(alphabetical);

  function select(p: Place, id = "", group = "") {
    const list = available(p, series, election, inflation);
    const next = list.find((s) => keyOf(s) === id || s.id === id);
    const useOverview = group === "Overview" && overview.includes(id);
    if (group === "Census" && next && isCensus(next)) setTopic("Census");
    else setTopic(next && !useOverview ? next.topic : "Overview");
    setKey(next ? keyOf(next) : "");
    setPlace(p);
    setExpanded(false);
    setCandidate(undefined);
    setRestored(true);
    setZoom(1);
    setHover(undefined);
    setMore(false);
  }
  const districtId = districtOf(place);
  async function loadNear(id: string) {
    if (near[id]) return near[id];
    const found: Nearby = (await districtFile(id)).nearby;
    setNear((all) => ({ ...all, [id]: found }));
    return found;
  }
  async function localAt(route: string) {
    const within = districts.find((d) => route.startsWith(d.path + "/"));
    if (!within) return undefined;
    return (await loadNear(within.id)).places.find((p) => p.path === route);
  }
  function inspect(p: Place) {
    if (phone) setCandidate(p);
    else pick(p);
  }
  function showFigure(s: Story) {
    const group = highlights.includes(s) ? "Overview" : s.topic;
    setTopic(group);
    setKey(keyOf(s));
    setMore(false);
    requestAnimationFrame(() => {
      document.getElementById("mobile-reader")?.scrollIntoView();
    });
  }
  function pick(p: Place) {
    request.current++;
    // The same topic and indicator, wherever the new place has it.
    select(p, keyOf(story), topic);
  }
  const local = Number(place.level === 3);
  useEffect(() => {
    if (leads[local]) return;
    (local ? import("@/generated/leads-local.json") : import("@/generated/leads.json"))
      .then((m) =>
        setLeads((all) => Object.assign([...all], { [local]: m.default as Leads })),
      )
      // The list still works without them.
      .catch(() => {});
  }, [local, leads]);
  // One figure for the list: a table's largest group, never its total.
  function figure(s: Story) {
    if (!leadIds.includes(s.id)) return s.text;
    const lead = leadOf(leads[local], place.id, s.id);
    return (
      lead && (
        <>
          <small>{lead.name}</small> {lead.share}
        </>
      )
    );
  }
  useEffect(() => {
    if (!districtId) return;
    let live = true;
    setFailed(false);
    loadNear(districtId).catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const route = params.get("place") ?? initial.path;
    const id = params.get("measure") ?? "";
    const p = route === initial.path ? initial : places.find((x) => x.path === route);
    const token = ++request.current;
    if (p) select(p, id, params.get("view") ?? "");
    else
      localAt(route)
        .then((local) => {
          if (token !== request.current) return;
          select(local ?? nepal, id, params.get("view") ?? "");
        })
        .catch(() => setFailed(true));
    // Restore only on mount. Later selections update the URL in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Keep the shared URL intact while the local bundle is in flight.
    if (!restored) return;
    const url = new URL(window.location.href);
    if (place.path !== initial.path) url.searchParams.set("place", place.path);
    else url.searchParams.delete("place");
    if (key) url.searchParams.set("measure", key);
    else url.searchParams.delete("measure");
    if (key && (topic === "Overview" || topic === "Census"))
      url.searchParams.set("view", topic);
    else url.searchParams.delete("view");
    // Next drops a link tapped while the map was loading if the address is
    // written before the next page arrives, even to the same address.
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [place, key, topic, restored, initial.path]);
  async function navigate(path: string) {
    const token = ++request.current;
    if (path.startsWith("/indicators/")) {
      const item = available(nepal, series, election, inflation).find(
        (s) => indicator(s.id) === path,
      );
      if (!item) return false;
      select(stories.some((s) => s.id === item.id) ? place : nepal, item.id);
      const section = phone ? "mobile-reader" : "indicators";
      document.getElementById(section)?.scrollIntoView();
      return true;
    }
    if (!path.startsWith("/np/")) return false;
    let target = places.find((p) => href(p) === path);
    if (!target) {
      target = await localAt(path.slice(4, -1)).catch(() => undefined);
      if (token !== request.current) return true;
    }
    if (!target) return false;
    pick(target);
    document.getElementById("atlas")?.scrollIntoView();
    return true;
  }
  useEffect(() => {
    function restart() {
      request.current++;
      select(nepal);
      window.history.replaceState(null, "", "/");
      window.scrollTo(0, 0);
    }
    window.addEventListener("dn-home", restart);
    return () => window.removeEventListener("dn-home", restart);
  });
  const { row, fit } = useFit(tabs.join());
  function choose(group: string) {
    const first = options(group)[0];
    setTopic(group);
    setKey(keyOf(first));
    setMore(false);
  }
  const directory = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const example = districts.find((p) => p.name === "Kathmandu")!;
  const preview = hover ?? place;
  // Names first, then what lies inside a province or district of that name.
  const everywhere = [nepal, ...provinces, ...districts, ...everyLocal];
  const named = (p?: Place) =>
    !!p?.name.toLowerCase().includes(query.trim().toLowerCase());
  const matches = [
    ...everywhere.filter(named),
    ...everywhere.filter((p) => p.level > 1 && !named(p) && named(byId.get(p.parent!))),
  ];
  function openDirectory() {
    setQuery("");
    directory.current?.showModal();
    if (!everyLocal.length)
      import("@/generated/home-local.json")
        .then((m) => setEveryLocal(m.default))
        .catch(() => setFailed(true));
  }
  function goTo(p: Place) {
    directory.current?.close();
    pick(p);
    document.getElementById("atlas")?.scrollIntoView();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        setExpanded(false);
      }
      if (
        e.key !== "/" ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector("dialog[open]") ||
        document.activeElement?.matches("input,select,textarea,[contenteditable]")
      )
        return;
      e.preventDefault();
      document.querySelector<HTMLInputElement>(".home-search input")?.focus();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <>
      <div className="dn-search">
        <p>
          <b>Nepal in data:</b>{" "}
          <span className="dn-wide">official statistics for </span>
          77 districts, 753 local governments and their wards.
        </p>
        <Search
          size="home"
          placeholder="Find a place or a figure"
          onExplore={navigate}
        />
        <div className="dn-suggest">
          <span>Try</span>
          {/* Both sets are written into the page, and the stylesheet shows one,
              so a phone never draws the computer's layout first. */}
          <div className="dn-narrow">
            <button onClick={() => inspect(example)}>Kathmandu</button>
            <button onClick={() => navigate("/np/karnali/humla/simkot/")}>
              Simkot
            </button>
            <button onClick={() => navigate(indicator("literacy_rate"))}>
              Literacy
            </button>
            <button onClick={() => navigate(indicator("cpi_inflation_fiscal_year"))}>
              Inflation
            </button>
          </div>
          <div className="dn-wide">
            <button onClick={() => goTo(example)}>Kathmandu</button>
            <button onClick={() => navigate("/np/gandaki/gorkha/chumanubri/")}>
              Chumanubri
            </button>
            <button onClick={() => navigate(indicator("cpi_inflation_fiscal_year"))}>
              Inflation
            </button>
            <button onClick={() => navigate(indicator("absent_population_abroad"))}>
              Migration
            </button>
          </div>
        </div>
      </div>
      <section
        id="atlas"
        aria-label="Explore places"
        data-drilled={!!district}
        data-expanded={expanded}
      >
        <div className="dn-map">
          <button className="dn-skip" onClick={openDirectory}>
            Skip map and choose a place
          </button>
          {district ? (
            <div>
              <div className="dn-between">
                <button onClick={() => pick(nepal)}>← Nepal map</button>
                <button onClick={openDirectory}>All districts →</button>
              </div>
              {failed ? (
                <a href={href(place)}>Open place page →</a>
              ) : around ? (
                <LocalMap
                  choices={choices}
                  data={around.shapes}
                  starts={around.starts}
                  place={place}
                  pick={inspect}
                />
              ) : (
                <p>Loading local boundaries…</p>
              )}
            </div>
          ) : (
            <CountryMap
              districts={districts}
              chosen={place}
              preview={preview}
              pick={inspect}
              hover={setHover}
              zoom={zoom}
            />
          )}
          <div
            className="dn-summary"
            data-default={place.level === 0}
            data-long={preview.name.length > 13}
            hidden={zoom > 1}
          >
            <div className="dn-kicker">
              {preview.level > 0 && byId.get(preview.parent!)?.name + " / "}
              {levels[preview.level]}
            </div>
            <h2>{preview.name}</h2>
            <p>
              <strong>{display(preview.values[0], 0)}</strong> literacy · ages 5+
            </p>
            <SourceLink className="dn-source" dataset={censusStory(preview, 0).dataset}>
              2021 Census
            </SourceLink>
            {district && (
              <label>
                Local government
                <select
                  aria-label="Choose local government"
                  value={place.level === 3 ? place.id : ""}
                  onChange={(e) =>
                    pick(choices.find((p) => p.id === e.target.value) ?? district)
                  }
                >
                  <option value="">All of {district.name} district</option>
                  {choices.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="dn-tools">
              <a
                href="#indicators"
                onClick={(e) => {
                  if (preview !== place) pick(preview);
                  if (phone) {
                    e.preventDefault();
                    document.getElementById("mobile-reader")?.scrollIntoView();
                  }
                }}
              >
                See all data ↓
              </a>
              <a href={"/compare/?p=" + preview.path}>Compare</a>
            </div>
          </div>
          {!district && (
            <>
              <button className="dn-all" onClick={openDirectory}>
                All districts →
              </button>
              <button
                className="dn-expand"
                aria-label={expanded ? "Close full map" : "Expand map"}
                aria-pressed={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    d={
                      expanded
                        ? "M5 5l14 14M19 5L5 19"
                        : "M3 9V3h6M15 3h6v6M3 15v6h6M21 15v6h-6"
                    }
                  />
                </svg>
              </button>
              <div className="dn-controls">
                <button
                  aria-label="Zoom in"
                  disabled={zoom === 8}
                  onClick={() => setZoom(zoom * 2)}
                >
                  +
                </button>
                <button
                  aria-label="Zoom out"
                  disabled={zoom === 1}
                  onClick={() => setZoom(zoom / 2)}
                >
                  −
                </button>
                <button onClick={() => pick(nepal)}>Reset</button>
              </div>
            </>
          )}
        </div>
      </section>
      {candidate && (
        <PlaceSheet
          place={candidate}
          parent={byId.get(candidate.parent ?? "")?.name}
          close={() => setCandidate(undefined)}
          explore={() => goTo(candidate)}
        />
      )}
      <dialog className="dn-directory" ref={directory} aria-label="Change place">
        <div className="dn-between">
          <h2>Change place</h2>
          <button onClick={() => directory.current?.close()}>Close</button>
        </div>
        <input
          type="search"
          placeholder="Search any place"
          aria-label="Search any place"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.slice(0, 90).map((p) => (
          <button key={p.id} onClick={() => goTo(p)}>
            {p.name}
            <small>
              {levels[p.level]} {byId.get(p.parent ?? "")?.name}
            </small>
          </button>
        ))}
        {!matches.length && <p>No matching place. Try a shorter name.</p>}
      </dialog>
      <MobileFigures
        open={phone}
        place={place}
        stories={stories}
        highlights={highlights}
        story={story}
        select={showFigure}
        storyKey={keyOf}
        figure={figure}
      />
      <section id="indicators">
        <nav aria-label="Selected place" className="dn-trail">
          <div>
            {place.level > 0 && (
              <button
                onClick={() => pick(crumbs[crumbs.length - 2])}
                aria-label="Go up one level"
              >
                ↑
              </button>
            )}
            {crumbs.map((p) =>
              p === place ? (
                <strong key={p.id}>{p.name}</strong>
              ) : (
                <button key={p.id} onClick={() => pick(p)}>
                  {p.name} ›
                </button>
              ),
            )}
          </div>
          <button onClick={openDirectory}>Change place</button>
          <a href={"/compare/?p=" + place.path}>Compare</a>
        </nav>
        {place.level > 0 && (
          <div className="dn-place-scope">
            {/* The place, its district and Nepal. The trail has the province. */}
            {crumbs
              .filter((p) => p === place || p.level !== 1)
              .reverse()
              .map((p) =>
                p === place ? (
                  <span key={p.id}>{p.name}</span>
                ) : (
                  <button key={p.id} onClick={() => pick(p)}>
                    {p.name}
                  </button>
                ),
              )}
            {topic !== "Census" && stories.some((s) => s.period !== "2021 Census") && (
              <small>Mixed reference periods</small>
            )}
          </div>
        )}
        <div className="dn-between dn-heading">
          <h2>{levels[place.level]} indicators</h2>
          <a href="#atlas">↑ Map</a>
        </div>
        <div
          className="dn-tools dn-tabs"
          ref={menu}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setMore(false);
              menu.current
                ?.querySelector<HTMLButtonElement>("[aria-expanded]")
                ?.focus();
            }
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMore(false);
          }}
        >
          <div className="dn-row" ref={row}>
            {tabs.map((t, i) => (
              <button
                key={t}
                data-name={t}
                aria-pressed={topic === t}
                style={
                  fit !== undefined && i >= fit ? { visibility: "hidden" } : undefined
                }
                onClick={() => choose(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            className="dn-more"
            style={{ visibility: fit === tabs.length ? "hidden" : undefined }}
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            More <span aria-hidden="true">⌄</span>
          </button>
          {more && (
            <div className="dn-popup">
              {tabs.slice(fit).map((t) => (
                <button
                  key={t}
                  aria-pressed={topic === t}
                  onClick={() => {
                    choose(t);
                    menu.current
                      ?.querySelector<HTMLButtonElement>("[aria-expanded]")
                      ?.focus();
                  }}
                >
                  {t}
                </button>
              ))}
              <Link href="/indicators/">All indicators →</Link>
            </div>
          )}
        </div>
        <div className="dn-split">
          <div className="dn-list">
            {shown.map((s) => (
              <button
                key={keyOf(s)}
                aria-pressed={s === story}
                onClick={() => setKey(keyOf(s))}
              >
                {s.title}
                <strong>{figure(s)}</strong>
              </button>
            ))}
          </div>
          <div className="dn-measure">
            <label htmlFor="dn-indicator">Choose an indicator</label>
            <select
              id="dn-indicator"
              className="dn-switch"
              aria-label="Select indicator"
              value={keyOf(story)}
              onChange={(e) => setKey(e.target.value)}
            >
              {shown.map((s) => (
                <option key={keyOf(s)} value={keyOf(s)}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
          <Reader
            key={ages ? "population" : keyOf(story)}
            story={story}
            place={place}
            index={ages ? 5 : index}
            election={election}
            siblings={(place.level === 3 ? (around?.places ?? []) : places).filter(
              (p) => p.level === place.level && p.parent === place.parent,
            )}
            pick={pick}
            tab={story.id === "age_sex" ? "age" : tab}
            setTab={(id) => {
              // Age and sex keeps its own entry, so its address can be shared.
              if (ages) setKeyOnly(id === "age" ? "age_sex" : "population");
              setTab(id);
            }}
          />
        </div>
        <div className="dn-between dn-rule">
          <a className="dn-cta" href={href(place) + "#profile"}>
            Full {place.name} profile
          </a>
          <Link className="dn-cta" href="/indicators/">
            Browse all indicators
          </Link>
        </div>
      </section>
    </>
  );
}
