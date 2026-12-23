"use client";

import { useEffect, useState, useRef } from "react";
import type { Distribution } from "@/lib/data";
import Link from "@/components/kit/Link";
import { PopulationPyramid } from "./PopulationPyramid";
import { RankedGroups } from "./RankedGroups";
import { Search } from "@/components/Search";
import { CountryMap, LocalMap } from "@/components/Atlas";
import {
  census,
  censusStory,
  display,
  fiscalStories,
  number,
  percent,
  type Place,
  type Story,
} from "@/lib/place-stories";
import { groupTopics } from "@/lib/group-topics";
import places from "@/generated/home.json";
import { MobileFigures, MobileNav, PlaceSheet } from "./MobileExplorer";

type Props = {
  initial?: Place;
  election: Distribution;
  series: Story[];
};

const levels = ["National", "Province", "District", "Local government"];
const nepal = places.find((p) => p.level === 0)!;
const alphabetical = (a: Place, b: Place) => a.name.localeCompare(b.name, "en");
const districts = places.filter((p) => p.level === 2).sort(alphabetical);
const provinces = places.filter((p) => p.level === 1).sort(alphabetical);
const byId = new Map(places.map((p) => [p.id, p]));
const href = (p: Place) => (p.level ? "/np/" + p.path + "/" : "/np/");
const indicator = (id: string) => "/indicators/" + id.replaceAll("_", "-") + "/";
const colors: Record<string, string> = {
  party_2528: "#195898",
  party_2583: "#14814e",
  party_2598: "#edbf23",
  party_2557: "#c32e42",
  party_2501: "#78458e",
  party_2604: "#ab580d",
};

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
    points: [],
    note:
      e.members[0].name +
      " won " +
      e.members[0].value +
      " of " +
      total +
      " directly elected seats (" +
      ((100 * e.members[0].value) / total).toFixed(1) +
      "%). The chamber below shows only the first-past-the-post results.",
  };
}

function Seats({ e, table }: { e: Distribution; table: boolean }) {
  const [party, setParty] = useState("");
  const seats = e.members.flatMap((m) => Array.from({ length: m.value }, () => m));
  if (table)
    return (
      <table>
        <thead>
          <tr>
            <th>Party</th>
            <th>Seats</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          {e.members.map((m) => (
            <tr key={m.memberId}>
              <th>{m.name}</th>
              <td>{m.value}</td>
              <td>{((100 * m.value) / seats.length).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  // Distribute each party across concentric arcs in angular order.
  const dots = [21, 27, 33, 39, 45]
    .flatMap((n, j) =>
      Array.from({ length: n }, (_, k) => ({
        angle: Math.PI * (1 - k / (n - 1)),
        r: 84 + j * 27,
      })),
    )
    .sort((a, b) => b.angle - a.angle);
  return (
    <>
      {dots.length === seats.length && (
        <svg
          viewBox="0 0 410 216"
          aria-label="One dot per directly elected seat"
          role="img"
        >
          {seats.map((m, i) => (
            <circle
              key={i}
              cx={205 + dots[i].r * Math.cos(dots[i].angle)}
              cy={201 - dots[i].r * Math.sin(dots[i].angle)}
              r="5.7"
              fill={colors[m.memberId] ?? "#636f80"}
              opacity={!party || party === m.memberId ? 1 : 0.13}
            />
          ))}
        </svg>
      )}
      {e.members.map((m) => (
        <button
          className="dn-party"
          key={m.memberId}
          aria-pressed={party === m.memberId}
          onClick={() => setParty(party === m.memberId ? "" : m.memberId)}
        >
          <i style={{ background: colors[m.memberId] ?? "#636f80" }} />
          {m.name}
          <strong>{m.value}</strong>
          <span>{((100 * m.value) / seats.length).toFixed(1)}%</span>
        </button>
      ))}
    </>
  );
}

function LiteracyHistory({
  place,
  points,
  benchmark,
}: {
  place: Place;
  points: Story["points"];
  benchmark: Story["points"];
}) {
  const values = [...points, ...benchmark].map((p) => p.value);
  const low = Math.min(...values) - 4;
  const range = Math.max(...values) + 4 - low;
  const y = (value: number) => 166 - (146 * (value - low)) / range;
  return (
    <figure className="dn-literacy">
      <div>
        <span>{place.name}</span>
        <span>Nepal</span>
      </div>
      <svg
        viewBox="0 0 500 210"
        role="img"
        aria-label={place.name + " and Nepal literacy rates at the two censuses"}
      >
        {[points, benchmark].map(([a, b], i) => {
          const color = i ? "#52677a" : "#185596";
          const label = (n: number) => {
            const value = i ? benchmark[n] : points[n];
            const other = i ? points[n] : benchmark[n];
            const gap = y(value.value) - y(other.value);
            const shift = gap === 0 ? i * 24 - 12 : Math.sign(gap) * 12;
            return y(value.value) + (Math.abs(gap) < 22 ? shift : 0) + 5;
          };
          return (
            <g key={i} fill={color} fontSize="15">
              <line
                x1="82"
                x2="418"
                y1={y(a.value)}
                y2={y(b.value)}
                stroke={color}
                strokeDasharray={i ? "4 4" : "none"}
                strokeWidth={i ? 1.6 : 3}
              />
              <circle cx="82" cy={y(a.value)} r="5" />
              <circle cx="418" cy={y(b.value)} r="5" />
              <text x="71" y={label(0)} textAnchor="end">
                {a.text}
              </text>
              <text x="430" y={label(1)}>
                {b.text}
              </text>
            </g>
          );
        })}
        {points.map((p, i) => (
          <text
            key={p.year}
            x={i ? 418 : 82}
            y="201"
            textAnchor="middle"
            fontSize="15"
            fill="#4e6175"
          >
            {p.year}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function populationChange(place: Place) {
  const start = place.prior[5];
  const change = place.values[5] - start;
  if (!change) return "Population was unchanged from 2011 to 2021.";
  const percent = (100 * Math.abs(change)) / start;
  const rate = percent < 0.1 ? percent.toPrecision(1) : percent.toFixed(1);
  const direction = change > 0 ? "grew" : "fell";
  const count = number.format(Math.abs(change));
  return `Population ${direction} by ${count} (${rate}%) from 2011 to 2021.`;
}

function Trend({
  story,
  table,
  index,
  place,
}: {
  story: Story;
  table: boolean;
  index: number;
  place: Place;
}) {
  const { points } = story;
  const [at, setAt] = useState(points.length - 1);
  const [peers, setPeers] = useState(index >= 0 && points.length === 1);
  const rows =
    peers && index >= 0
      ? [
          place,
          ...places.filter((p) =>
            place.level === 0 ? p.level === 1 : p.id === place.parent,
          ),
        ].map((p) => ({
          label:
            story.id === "population" && p.name === place.name && p.id !== place.id
              ? p.name + " " + levels[p.level].toLowerCase()
              : p.name,
          value: p.values[index],
          text: display(p.values[index], index),
        }))
      : points.map((p) => ({
          ...p,
          label: p.label ? p.label + " · " + p.status : String(p.year),
        }));
  const values = rows.map((r) => r.value);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  if (!points.length) return <p>No comparable historical observations.</p>;
  const population = story.id === "population" && index >= 0 && points.length === 2;
  const parent = place.parent ? byId.get(place.parent) : undefined;
  const national = censusStory(nepal, 0).points;
  const paired =
    !peers &&
    place.level > 0 &&
    index === 0 &&
    points.length === 2 &&
    national.length === 2 &&
    points.every((p, i) => p.year === national[i].year);
  const first = points[0],
    last = points.at(-1)!;
  const change = last.value - first.value;
  const signed = (x: number) => (x > 0 ? "+" : "") + number.format(x);
  const rate = index >= 0 ? percent(index) : story.text.includes("%");
  const x = (year: number) =>
    12 + (476 * (year - first.year)) / (last.year - first.year || 1);
  const y = (value: number) => 16 + (156 * (hi - value)) / (hi - lo || 1);
  return (
    <>
      {index >= 0 && points.length > 1 && (
        <div className="dn-tools">
          <button aria-pressed={!peers} onClick={() => setPeers(false)}>
            History
          </button>
          <button aria-pressed={peers} onClick={() => setPeers(true)}>
            {place.level ? "Compare with parent" : "Provinces"}
          </button>
        </div>
      )}
      {table ? (
        <table>
          <thead>
            <tr>
              <th>{peers ? "Place" : "Year"}</th>
              <th>{story.title}</th>
              {paired && <th>Nepal</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <th>{r.label}</th>
                <td>{r.text}</td>
                {paired && <td>{national[i].text}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : paired ? (
        <LiteracyHistory place={place} points={points} benchmark={national} />
      ) : (rows.length <= 2 && index >= 0) || peers || rows.length === 1 ? (
        <div>
          {rows.map((r, i) => (
            <div className="dn-bar" key={i}>
              <span>{r.label}</span>
              <div>
                <i style={{ width: (100 * r.value) / (rate ? 100 : hi || 1) + "%" }} />
              </div>
              <strong>{r.text}</strong>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="dn-between">
            <label htmlFor="dn-year">
              Year · {points[at].label ?? points[at].year} {points[at].status}
            </label>
            <strong>{points[at].text}</strong>
          </div>
          <svg
            viewBox="0 0 500 194"
            role="img"
            aria-label={story.title + " over time"}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const target = (500 * (event.clientX - box.left)) / box.width;
              setAt(
                points.reduce(
                  (best, p, i) =>
                    Math.abs(x(p.year) - target) <
                    Math.abs(x(points[best].year) - target)
                      ? i
                      : best,
                  0,
                ),
              );
            }}
          >
            {[16, 68, 120, 172].map((v) => (
              <path key={v} d={"M12 " + v + "h476"} stroke="#d6dfe6" />
            ))}
            <polyline
              fill="none"
              stroke="#18548d"
              strokeWidth="3"
              points={points.map((p) => x(p.year) + "," + y(p.value)).join(" ")}
            />
            <circle
              cx={x(points[at].year)}
              cy={y(points[at].value)}
              r="6"
              fill="#b41f40"
            />
          </svg>
          <input
            id="dn-year"
            type="range"
            min="0"
            max={points.length - 1}
            value={at}
            aria-valuetext={
              (points[at].label ?? points[at].year) + " " + points[at].text
            }
            onChange={(e) => setAt(Number(e.target.value))}
          />
          <div className="dn-between">
            <span>{first.label ?? first.year}</span>
            <span>{last.label ?? last.year}</span>
          </div>
        </>
      )}
      {population && (
        <p className="dn-change">
          {populationChange(place)}
          {peers && parent && parent.level > 0 && (
            <>
              <br />
              {parent.name} {levels[parent.level].toLowerCase()} ·{" "}
              {populationChange(parent)}
            </>
          )}
        </p>
      )}
      {!population && !peers && points.length > 1 && (
        <p className="dn-change">
          {index >= 0 && !rate && first.value !== 0 && signed(change) + " · "}
          {rate
            ? signed(change) + " percentage points"
            : first.value
              ? signed((100 * change) / Math.abs(first.value)) + "%"
              : signed(change)}{" "}
          since {first.label ?? first.year}
        </p>
      )}
    </>
  );
}

const archive = "https://www.nsonepal.gov.np/content/7695/7695-population-2011/";

function Reader({
  story,
  place,
  index,
  election,
  showAge,
}: {
  story: Story;
  place: Place;
  index: number;
  election: Distribution;
  showAge: () => void;
}) {
  const [table, setTable] = useState(false);
  const [message, setMessage] = useState("");
  const seats = story.id === election.indicatorId;
  const groups = groupTopics.find((t) => t.id === story.id);
  async function copy(cite: boolean, share = false) {
    try {
      const url = window.location.href.split("#")[0] + "#indicators";
      const citation = [
        place.name,
        story.title,
        story.text,
        story.period,
        story.status,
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
      ].join(" · ");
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
      <h3>{seats ? "Who won the constituency seats?" : story.title}</h3>
      {!seats && <strong className="dn-figure">{story.text}</strong>}
      {seats && <p>{story.note}</p>}
      <small>
        {story.period} · {story.status}
      </small>
      {!seats && <p>{story.note}</p>}
      {story.id === "population" && place.level >= 2 && (
        <button className="dn-age-link" onClick={showAge}>
          Age and sex · Population pyramid →
        </button>
      )}
      <div className="dn-between dn-rule">
        <span>{seats ? "Direct seats by party" : story.title}</span>
        <button onClick={() => setTable(!table)}>
          Show as {table ? "chart" : "table"}
        </button>
      </div>
      {seats ? (
        <Seats e={election} table={table} />
      ) : story.id === "age_sex" ? (
        <PopulationPyramid place={place} table={table} />
      ) : groups ? (
        <RankedGroups topic={groups} place={place} table={table} />
      ) : (
        <Trend story={story} table={table} index={index} place={place} />
      )}
      {index >= 0 && index < place.prior.length && (
        <small>
          2011 figures use the later geographic boundaries.{" "}
          <a href={archive}>CBS 2011 ↗</a>
        </small>
      )}
      <div className="dn-between dn-rule">
        <a href={story.url}>{story.source} ↗</a>
        <a href={indicator(story.id === "age_sex" ? "population" : story.id)}>
          Explore indicator →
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
  "remittances_percent_gdp",
  "hor_fptp_seats_won",
  "age_sex",
];
const isCensus = (s: Story) =>
  s.id === "age_sex" ||
  groupTopics.some((t) => t.id === s.id) ||
  census.some(([id, title]) => id === s.id && title === s.title);
const keyOf = (s: Story) =>
  s.id === "literate_population" ? s.id + "-" + s.title : s.id;
function available(place: Place, series: Story[], election: Distribution) {
  // Rank the finished stories without changing the census value array indices.
  const base = census.map((_, i) => censusStory(place, i));
  const population = base.find((s) => s.id === "population")!;
  const ordered = [population, ...base.filter((s) => s !== population)];
  if (place.level >= 2) {
    ordered.splice(4, 0, {
      ...population,
      id: "age_sex",
      title: "Age and sex",
      note:
        "Population by five-year age group, with ages 80 and over grouped together." +
        (place.level === 3 ? " Local counts exclude institutions." : ""),
      points: population.points.slice(-1),
    });
  }
  // After the headline census figures, before the housing measures.
  ordered.splice(
    ordered.findIndex((s) => s.id === "households_by_drinking_water"),
    0,
    ...groupTopics.map((t) => ({
      ...population,
      id: t.id,
      title: t.title,
      note: t.note + (place.level === 3 ? " Local counts exclude institutions." : ""),
      points: population.points.slice(-1),
    })),
  );
  const fiscal = fiscalStories(place);
  return place.level
    ? [...ordered, ...fiscal]
    : [electionStory(election), ...ordered, ...fiscal, ...series];
}

export function HomeExplorer({ election, series, initial = nepal }: Props) {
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
  const [locals, setLocals] = useState<Place[]>([]);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<Place>();
  const [topic, setTopic] = useState("Overview");
  const [key, setKey] = useState("");
  const [restored, setRestored] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [more, setMore] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const stories = available(place, series, election);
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
  const choices = locals.filter((p) => p.parent === district?.id).sort(alphabetical);

  function select(p: Place, id = "", group = "") {
    const list = available(p, series, election);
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
    const keep = isCensus(story) || story.topic === "Budget";
    select(p, keep ? keyOf(story) : "", topic);
  }
  useEffect(() => {
    if (place.level < 2 || locals.length) return;
    import("@/generated/home-local.json")
      .then((m) => setLocals(m.default))
      .catch(() => setFailed(true));
  }, [place, locals.length]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const route = params.get("place") ?? initial.path;
    const id = params.get("measure") ?? "";
    const p = route === initial.path ? initial : places.find((x) => x.path === route);
    const token = ++request.current;
    if (p) select(p, id, params.get("view") ?? "");
    else
      import("@/generated/home-local.json")
        .then((m) => {
          if (token !== request.current) return;
          setLocals(m.default);
          select(
            m.default.find((x) => x.path === route) ?? nepal,
            id,
            params.get("view") ?? "",
          );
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
    window.history.replaceState(null, "", url);
  }, [place, key, topic, restored, initial.path]);
  async function navigate(path: string) {
    const token = ++request.current;
    if (path.startsWith("/indicators/")) {
      const item = available(nepal, series, election).find(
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
      const data = await import("@/generated/home-local.json");
      if (token !== request.current) return true;
      setLocals(data.default);
      target = data.default.find((p) => href(p) === path);
    }
    if (!target) return false;
    pick(target);
    document.getElementById("atlas")?.scrollIntoView();
    return true;
  }
  function choose(group: string) {
    const first = options(group)[0];
    setTopic(group);
    setKey(keyOf(first));
    setMore(false);
  }
  const directory = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const example = districts.find((p) => p.name === "Kathmandu")!;
  const preview = hover ?? (place.level ? place : example);
  const matches = [nepal, ...provinces, ...districts, ...locals].filter((p) =>
    p.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function openDirectory() {
    setQuery("");
    directory.current?.showModal();
    if (!locals.length)
      import("@/generated/home-local.json")
        .then((m) => setLocals(m.default))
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
          {phone
            ? "Explore Nepal’s people, economy and places."
            : "Explore Nepal’s people, economy and places through official statistics."}
        </p>
        <Search
          size="home"
          placeholder="Find a place or a figure"
          onExplore={navigate}
        />
        <div className="dn-suggest">
          <span>Try</span>
          {phone ? (
            <>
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
            </>
          ) : (
            <>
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
            </>
          )}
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
              ) : (
                <LocalMap choices={choices} place={place} pick={inspect} />
              )}
            </div>
          ) : (
            <CountryMap
              districts={districts}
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
              {byId.get(preview.parent ?? "")?.name} / {levels[preview.level]}
            </div>
            <h2>{preview.name}</h2>
            <p>
              <strong>{display(preview.values[0], 0)}</strong> literacy · ages 5+
            </p>
            <a className="dn-source" href={censusStory(preview, 0).url}>
              2021 Census · Rate
            </a>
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
              {phone && (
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
              )}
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
      {phone && (
        <MobileNav place={place} explore={openDirectory} home={() => goTo(nepal)} />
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
        <select
          aria-label="Choose province"
          value={province?.id ?? ""}
          onChange={(e) => goTo(byId.get(e.target.value) ?? nepal)}
        >
          <option value="">All provinces</option>
          {provinces.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Find a district on the map"
          value={district?.id ?? ""}
          onChange={(e) => goTo(byId.get(e.target.value) ?? nepal)}
        >
          <option value="">All districts</option>
          {districts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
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
      {phone && (
        <MobileFigures
          place={place}
          stories={stories}
          highlights={highlights}
          story={story}
          select={showFigure}
          storyKey={keyOf}
        />
      )}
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
        {place.level > 0 && topic !== "Census" && (
          <div className="dn-place-scope">
            <span>{place.name}</span>
            <button onClick={() => pick(nepal)}>Nepal only</button>
            <small>
              {stories.some((s) => s.period !== "2021 Census")
                ? "Mixed reference periods"
                : "2021 Census"}
            </small>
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
          {tabs.slice(0, 6).map((t) => (
            <button aria-pressed={topic === t} onClick={() => choose(t)} key={t}>
              {t}
            </button>
          ))}
          <button
            className="dn-more"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            More <span aria-hidden="true">⌄</span>
          </button>
          {more && (
            <div className="dn-popup">
              {tabs.slice(3).map((t, i) => (
                <button
                  key={t}
                  data-extra={i >= 3}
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
        {topic === "Census" && (
          <p className="dn-periods">
            {place.name} · {levels[place.level]} · 2021 Census
            {story.points.length > 1 && " with 2011 comparison"}
          </p>
        )}
        <div className="dn-split">
          <div className="dn-list">
            {shown.map((s) => (
              <button
                key={keyOf(s)}
                aria-pressed={s === story}
                onClick={() => setKey(keyOf(s))}
              >
                {s.title}
                {topic === "Census" && <strong>{s.text}</strong>}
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
            key={place.id + keyOf(story)}
            story={story}
            place={place}
            index={index}
            election={election}
            showAge={() => setKey("age_sex")}
          />
        </div>
        <div className="dn-between dn-rule">
          <a href="/about/#maps">Map credits</a>
          <a href={href(place) + "#profile"}>{place.name} · All data →</a>
          <Link href="/indicators/">Browse indicators →</Link>
        </div>
      </section>
    </>
  );
}
