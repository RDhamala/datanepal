"use client";

import { useEffect, useState, useRef } from "react";
import type { Distribution } from "@/lib/data";
import { visibleLabels } from "@/lib/visible-labels";
import Link from "@/components/kit/Link";
import { Search } from "@/components/Search";
import { MapLabelLayer } from "@/components/MapLabels";
import type { MetricMapFeature } from "@/components/MetricMap";
import sources from "@/generated/home-sources.json";
import places from "@/generated/home.json";

type Place = (typeof places)[number];
type Point = {
  label?: string;
  status?: string;
  year: number;
  value: number;
  text: string;
};
type Story = {
  id: string;
  title: string;
  topic: string;
  note: string;
  period: string;
  status: string;
  source: string;
  url: string;
  text: string;
  points: Point[];
};
type Props = {
  features: MetricMapFeature[];
  width: number;
  height: number;
  election: Distribution;
  series: Story[];
};

const levels = ["National", "Province", "District", "Local government"];
const census = [
  [
    "literacy_rate",
    "Literacy rate",
    "Education",
    "People aged five and over who can read and write.",
  ],
  ["households", "Households", "Population", "Households counted in the census."],
  [
    "absent_population_abroad",
    "Living abroad",
    "Migration",
    "People reported by their households as living abroad on census night.",
  ],
  [
    "population_5plus",
    "Population aged 5+",
    "Population",
    "People aged five and over.",
  ],
  [
    "literate_population",
    "Literate population",
    "Education",
    "People aged five and over who can read and write.",
  ],
  ["population", "Population", "Population", "Residents counted in the 2021 census."],
  [
    "literate_population",
    "Women’s literacy",
    "Education",
    "Literacy among women and girls aged five and over.",
  ],
  [
    "literate_population",
    "Men’s literacy",
    "Education",
    "Literacy among men and boys aged five and over.",
  ],
  [
    "households_by_drinking_water",
    "Piped water",
    "Housing",
    "Households with piped water on their premises.",
  ],
  [
    "households_by_facility",
    "Internet at home",
    "Housing",
    "Households with internet access.",
  ],
  [
    "households_by_lighting",
    "Electric lighting",
    "Housing",
    "Households using electricity for lighting.",
  ],
  ["households_by_toilet", "Toilet access", "Housing", "Households with a toilet."],
  [
    "households_by_cooking_fuel",
    "Firewood for cooking",
    "Housing",
    "Households using firewood as their main cooking fuel.",
  ],
  [
    "population_by_disability",
    "Reported disability",
    "Health",
    "Share of the population reporting a disability.",
  ],
  [
    "population_by_economic_activity",
    "Employment",
    "Labour",
    "People usually active and employed as a share of everyone aged ten and over.",
  ],
  [
    "absent_population_by_reason",
    "Abroad for paid work",
    "Migration",
    "People away for a wage or salary as a share of all people reported abroad.",
  ],
];
const nepal = places.find((p) => p.level === 0)!;
const alphabetical = (a: Place, b: Place) => a.name.localeCompare(b.name, "en");
const districts = places.filter((p) => p.level === 2).sort(alphabetical);
const provinces = places.filter((p) => p.level === 1).sort(alphabetical);
const byId = new Map(places.map((p) => [p.id, p]));
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = (i: number) => i === 0 || i > 5;
const display = (v: number, i: number) =>
  percent(i) ? v.toFixed(1) + "%" : number.format(v);
const href = (p: Place) => (p.level ? "/np/" + p.path + "/" : "/np/");
const indicator = (id: string) => "/indicators/" + id.replaceAll("_", "-") + "/";
const names = [
  "Darchula",
  "Humla",
  "Kailali",
  "Dang",
  "Gorkha",
  "Kathmandu",
  "Rautahat",
  "Taplejung",
  "Jhapa",
];
const colors: Record<string, string> = {
  party_2528: "#195898",
  party_2583: "#14814e",
  party_2598: "#edbf23",
  party_2557: "#c32e42",
  party_2501: "#78458e",
  party_2604: "#ab580d",
};

const fiscalItems = [
  [
    "federal_transfers_to_local_governments",
    "Federal grants",
    "Budget",
    "Funds allocated to local governments. Allocations can differ from actual spending.",
  ],
  [
    "local_government_expenditure",
    "Local government spending",
    "Budget",
    "Total expenditure across all funding sources.",
  ],
  [
    "gdp_current_npr",
    "Gross domestic product",
    "Economy",
    "Output at current prices, in Nepalese rupees.",
  ],
  [
    "cpi_inflation_fiscal_year",
    "Inflation",
    "Economy",
    "Annual change in consumer prices, measured over Nepal’s fiscal year.",
  ],
];
function fiscalStories(p: Place): Story[] {
  return fiscalItems.flatMap(([id, title, topic, description]) => {
    const points = p.finance
      .filter((row) => row.id === id)
      .map((row) => {
        const { year, value, status, dataset } = row;
        const label =
          "FY " +
          (year + 57) +
          "/" +
          String(year + 58).slice(-2) +
          " (" +
          year +
          "/" +
          String(year + 1).slice(-2) +
          ")";
        const text =
          id === "cpi_inflation_fiscal_year"
            ? value.toFixed(2) + "%"
            : "NPR " +
              new Intl.NumberFormat("en-US", {
                notation: "compact",
                maximumFractionDigits: 2,
              }).format(value);
        return { year, value, text, label, status, dataset };
      });
    const latest = points.at(-1);
    if (!latest) return [];
    const [source, url] = (sources as Record<string, string[]>)[latest.dataset] ?? [
      "Source details",
      "/datasets/",
    ];
    return [
      {
        id,
        title,
        topic,
        note: description + " Fiscal years run from mid-July to mid-July.",
        period: latest.label,
        status: latest.status,
        source,
        url,
        points,
        text: latest.text,
      },
    ];
  });
}

function censusStory(p: Place, i: number): Story {
  const [id, title, topic, note] = census[i];
  const text = display(p.values[i], i);
  const points = [{ year: 2021, value: p.values[i], text }];
  if (i < p.prior.length)
    points.unshift({ year: 2011, value: p.prior[i], text: display(p.prior[i], i) });
  return {
    id,
    title,
    topic,
    text,
    points,
    period: "2021 Census",
    status: percent(i) ? "Rate" : "Count",
    note:
      note +
      (p.level === 3 && [1, 3, 4, 5].includes(i)
        ? " Local counts exclude institutions."
        : ""),
    source: "National Statistics Office",
    url: "https://censusresults.nsonepal.gov.np/",
  };
}

function electionStory(e: Distribution): Story {
  const total = e.members.reduce((sum, m) => sum + m.value, 0);
  return {
    id: e.indicatorId,
    title: "Constituency seats",
    topic: "Elections",
    text: String(total),
    period: String(e.period),
    status: "Direct seats",
    source: "Election Commission Nepal",
    url: "https://result.election.gov.np/",
    points: [],
    note:
      e.members[0].name +
      " won " +
      e.members[0].value +
      " of the " +
      total +
      " first-past-the-post seats in the House of Representatives.",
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
          label: p.name,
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
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <th>{r.label}</th>
                <td>{r.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
      {!peers && points.length > 1 && (
        <p className="dn-change">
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

function Reader({
  story,
  place,
  index,
  election,
}: {
  story: Story;
  place: Place;
  index: number;
  election: Distribution;
}) {
  const [table, setTable] = useState(false);
  const [message, setMessage] = useState("");
  const seats = story.id === election.indicatorId;
  async function copy(cite: boolean) {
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
        "via DataNepal",
        url,
      ].join(" · ");
      await navigator.clipboard.writeText(cite ? citation : url);
      setMessage(cite ? "Citation copied" : "Link copied");
    } catch {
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
      <small>
        {story.period} · {story.status}
      </small>
      <p>{story.note}</p>
      <div className="dn-between dn-rule">
        <span>{seats ? "Direct seats by party" : story.title}</span>
        <button onClick={() => setTable(!table)}>
          Show as {table ? "chart" : "table"}
        </button>
      </div>
      {seats ? (
        <Seats e={election} table={table} />
      ) : (
        <Trend story={story} table={table} index={index} place={place} />
      )}
      {index >= 0 && index < place.prior.length && (
        <small>
          2011 figures use the later geographic boundaries.{" "}
          <a href="https://www.nsonepal.gov.np/content/7695/7695-population-2011/">
            CBS 2011 ↗
          </a>
        </small>
      )}
      <div className="dn-between dn-rule">
        <a href={story.url}>{story.source} ↗</a>
        <a href={indicator(story.id)}>Explore indicator →</a>
      </div>
      <div className="dn-tools">
        <button onClick={() => copy(false)}>Copy link</button>
        <button onClick={() => copy(true)}>Copy citation</button>
        <span role="status">{message}</span>
      </div>
    </article>
  );
}

const groups = [
  "Overview",
  "Population",
  "Education",
  "Migration",
  "Economy",
  "Health",
];
const keyOf = (s: Story) =>
  s.id === "literate_population" ? s.id + "-" + s.title : s.id;
function available(place: Place, series: Story[], election: Distribution) {
  const base = census.map((_, i) => censusStory(place, i));
  const fiscal = fiscalStories(place);
  return place.level
    ? [...base, ...fiscal]
    : [electionStory(election), ...base, ...fiscal, ...series];
}

export function HomeExplorer({ features, width, height, election, series }: Props) {
  const [place, setPlace] = useState(nepal);
  const [locals, setLocals] = useState<Place[]>([]);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<Place>();
  const [topic, setTopic] = useState("Overview");
  const [key, setKey] = useState("");
  const [zoom, setZoom] = useState(1);
  const [more, setMore] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const stories = available(place, series, election);
  const tabs = Array.from(new Set([...groups, ...stories.map((s) => s.topic)])).filter(
    (t) => t === "Overview" || stories.some((s) => s.topic === t),
  );
  const highlights = stories.filter((s) =>
    [
      "hor_fptp_seats_won",
      "population",
      "households",
      "absent_population_abroad",
      "literacy_rate",
      "cpi_inflation_fiscal_year",
      "life_expectancy_at_birth",
      "gdp_per_capita_usd",
    ].includes(s.id),
  );
  const shown =
    topic === "Overview" ? highlights : stories.filter((s) => s.topic === topic);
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
  const preview = hover ?? place;
  const crumbs = [
    nepal,
    province,
    district,
    place.level === 3 ? place : undefined,
  ].filter((p): p is Place => !!p);
  const detailIndex = index >= 0 ? index : 0;
  const choices = locals.filter((p) => p.parent === district?.id).sort(alphabetical);

  function select(p: Place, id = "", group = "") {
    const list = available(p, series, election);
    const next = list.find((s) => keyOf(s) === id || s.id === id);
    setTopic(next ? (group === "Overview" ? "Overview" : next.topic) : "Overview");
    setKey(next ? keyOf(next) : "");
    setPlace(p);
    setHover(undefined);
    setMore(false);
  }
  function pick(p: Place) {
    request.current++;
    select(p, index >= 0 || story.topic === "Budget" ? keyOf(story) : "", topic);
  }
  useEffect(() => {
    if (place.level < 2 || locals.length) return;
    import("@/generated/home-local.json")
      .then((m) => setLocals(m.default))
      .catch(() => setFailed(true));
  }, [place, locals.length]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const route = params.get("place") ?? "nepal";
    const id = params.get("measure") ?? "";
    const p = places.find((x) => x.path === route);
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
    const url = new URL(window.location.href);
    if (place.level) url.searchParams.set("place", place.path);
    else url.searchParams.delete("place");
    if (key) url.searchParams.set("measure", key);
    else url.searchParams.delete("measure");
    if (key && topic === "Overview") url.searchParams.set("view", topic);
    else url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
  }, [place, key, topic]);
  async function navigate(path: string) {
    const token = ++request.current;
    if (path.startsWith("/indicators/")) {
      const item = available(nepal, series, election).find(
        (s) => indicator(s.id) === path,
      );
      if (!item) return false;
      select(stories.some((s) => s.id === item.id) ? place : nepal, item.id);
      document.getElementById("indicators")?.scrollIntoView();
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
    const first =
      group === "Overview" ? highlights[0] : stories.find((s) => s.topic === group)!;
    setTopic(group);
    setKey(keyOf(first));
    setMore(false);
  }
  const labels = visibleLabels(features, width, height, Infinity, undefined, false);
  return (
    <>
      <div className="dn-search">
        <Search
          size="home"
          placeholder="Find a place or a figure"
          examples={["Kathmandu", "Simkot", "Literacy", "Migration"]}
          onExplore={navigate}
        />
      </div>
      <section id="atlas" aria-label="Explore places">
        <div className="dn-map">
          <div className="dn-summary" hidden={zoom > 1}>
            <div className="dn-kicker">
              {byId.get(preview.parent ?? "")?.name} {preview.level > 0 ? "/" : ""}{" "}
              {levels[preview.level]}
            </div>
            <h2>{preview.name}</h2>
            <p>
              <strong>{display(preview.values[detailIndex], detailIndex)}</strong>{" "}
              {census[detailIndex][1]}
            </p>
            <small>2021 Census · {percent(detailIndex) ? "Rate" : "Count"}</small>
            <div className="dn-tools">
              <a
                href="#indicators"
                onClick={() => {
                  if (hover) pick(hover);
                }}
              >
                See indicators ↓
              </a>
              <a href={"/compare/?p=" + preview.path}>Compare</a>
            </div>
          </div>
          <div className="dn-viewport">
            <svg
              role="group"
              aria-label="Districts of Nepal"
              viewBox={[-36, -24, width + 72, height + 48].join(" ")}
              style={{ width: zoom * 100 + "%" }}
            >
              {features.map((f) => {
                const p = byId.get(f.placeId)!;
                return (
                  <a
                    href={href(p)}
                    key={p.id}
                    aria-label={p.name + " district"}
                    onPointerEnter={() => setHover(p)}
                    onPointerLeave={() => setHover(undefined)}
                    onFocus={() => setHover(p)}
                    onBlur={() => setHover(undefined)}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      pick(p);
                      setZoom(1);
                    }}
                  >
                    <path
                      d={f.path}
                      fillRule="evenodd"
                      fill={
                        district === p
                          ? "#b41f40"
                          : province && p.parent === province.id
                            ? "#588ab8"
                            : "#94badd"
                      }
                      stroke="white"
                      strokeWidth="0.85"
                    />
                  </a>
                );
              })}
              <g
                data-tier="full"
                style={{ display: zoom > 1 ? "block" : "none", pointerEvents: "none" }}
              >
                <MapLabelLayer
                  labels={labels.map((l) => ({
                    at: { x: l.x, y: l.y },
                    lines: l.lines,
                    fontSize: l.fontSize,
                  }))}
                />
              </g>
              {zoom === 1 && (
                <g className="dn-labels">
                  {features.map((f) => {
                    if (!names.includes(f.name) && f.placeId !== district?.id)
                      return null;
                    const pos = f.label ?? f.dot;
                    if (!pos) return null;
                    const { x, y } = pos;
                    const up = [
                      "Humla",
                      "Darchula",
                      "Kathmandu",
                      "Gorkha",
                      "Taplejung",
                    ].includes(f.name);
                    const dx = f.name === "Darchula" ? -48 : up ? 25 : -21,
                      dy = up ? -48 : 49;
                    return (
                      <g
                        key={f.placeId}
                        fill={f.placeId === district?.id ? "#a41b35" : "#162639"}
                      >
                        <path
                          d={"M" + x + " " + y + "l" + dx + " " + dy}
                          stroke="currentColor"
                          strokeWidth=".7"
                        />
                        <circle cx={x} cy={y} r="2.9" stroke="white" />
                        <text
                          x={x + dx}
                          y={y + dy + (up ? -5 : 13)}
                          textAnchor="middle"
                        >
                          {f.name}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>
          </div>
        </div>
        <div className="dn-between dn-controls">
          <div className="dn-tools">
            <select
              aria-label="Choose province"
              value={province?.id ?? ""}
              onChange={(e) => pick(byId.get(e.target.value) ?? nepal)}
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
              onChange={(e) => pick(byId.get(e.target.value) ?? province ?? nepal)}
            >
              <option value="">All districts</option>
              {districts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {district && (
              <select
                aria-label="Choose local government"
                value={place.level === 3 ? place.id : ""}
                onChange={(e) =>
                  pick(choices.find((p) => p.id === e.target.value) ?? district)
                }
              >
                <option value="">
                  {locals.length
                    ? "Local governments"
                    : failed
                      ? "Unavailable"
                      : "Loading…"}
                </option>
                {choices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {failed && <a href={href(place)}>Open place page →</a>}
          </div>
          <div className="dn-tools">
            <a href="/about/#maps">Map credits</a>
            <button
              aria-label="Zoom in"
              disabled={zoom === 3}
              onClick={() => setZoom(zoom + 1)}
            >
              +
            </button>
            <button
              aria-label="Zoom out"
              disabled={zoom === 1}
              onClick={() => setZoom(zoom - 1)}
            >
              −
            </button>
            <button
              onClick={() => {
                setZoom(1);
                select(nepal);
                request.current++;
              }}
            >
              Reset
            </button>
          </div>
        </div>
      </section>
      <section id="indicators">
        {place.level > 0 && (
          <nav aria-label="Selected place" className="dn-tools">
            {crumbs.map((p) => (
              <button
                key={p.id}
                aria-current={place === p ? "location" : undefined}
                onClick={() => pick(p)}
              >
                {p.name}
              </button>
            ))}
          </nav>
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
          {tabs.slice(0, 5).map((t) => (
            <button aria-pressed={topic === t} onClick={() => choose(t)} key={t}>
              {t}
            </button>
          ))}
          <button
            className="dn-more"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            More ▾
          </button>
          {more && (
            <div className="dn-popup">
              {tabs.slice(2).map((t, i) => (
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
        <div className="dn-split">
          <div className="dn-list">
            <small>
              {shown.every((s) => s.period === "2021 Census")
                ? "2021 Census"
                : "Mixed reference periods"}
            </small>
            {shown.map((s) => (
              <button
                key={keyOf(s)}
                aria-pressed={s === story}
                onClick={() => setKey(keyOf(s))}
              >
                <span>
                  {s.title}
                  {(!place.level || s.period !== "2021 Census") && (
                    <small>
                      {s.period} · {s.status}
                    </small>
                  )}
                </span>
                <strong>{s.text}</strong>
              </button>
            ))}
            <a
              href={
                "/indicators/?coverage=" +
                ["national", "province", "district", "local"][place.level]
              }
            >
              All {levels[place.level].toLowerCase()} indicators →
            </a>
          </div>
          <select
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
          <Reader
            key={place.id + keyOf(story)}
            story={story}
            place={place}
            index={index}
            election={election}
          />
        </div>
        <div className="dn-between dn-rule">
          <a href={href(place)}>{place.name} · All data →</a>
          <Link href="/indicators/">Browse indicators →</Link>
        </div>
      </section>
    </>
  );
}
