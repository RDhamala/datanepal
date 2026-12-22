"use client";

import { useEffect, useState } from "react";
import Link from "@/components/kit/Link";
import places from "@/generated/home.json";
import { comparisons, difference, type Comparison } from "@/lib/comparisons";
import type { Place } from "@/lib/place-stories";

type Selection = { path: string; name: string };
type Props = {
  selected: Selection[];
  requested: string;
  view: string;
  year: string | null;
  onChange: (measure: string, view: string, year?: number) => void;
  onReference: (path: string) => void;
};

const colors = ["#174f88", "#b42040", "#007365", "#714792", "#97540c"];
const modes = ["Latest", "History", "Change", "Table"];

function Chart({
  item,
  selected,
  view,
  year,
  onChange,
  onReference,
}: Props & { item: Comparison }) {
  const { story, periods, id } = item;
  const last = periods[periods.length - 1];
  const match = periods.findIndex((p) => String(p.year) === year);
  const at = match < 0 ? periods.length - 1 : match;
  const setAt = (i: number) => {
    if (at !== i) onChange(id, mode, periods[i].year);
  };
  const history = periods.length > 1;
  const canChange = history && periods[0].cells.every((c) => c.value > 0);
  const supported = modes.filter(
    (m) => !(m === "Change" && !canChange) && !(m === "History" && !history),
  );
  const mode = supported.includes(view) ? view : "Latest";
  const trend = mode === "History" || mode === "Change";
  const point = trend ? periods[at] : last;
  const plot = (v: number, i: number) =>
    mode === "Change" ? 100 * (v / periods[0].cells[i].value - 1) : v;
  const rate = story.status === "Rate";
  const money = Boolean(last.cells[0].label);

  const base = point.cells[0].value;
  const values = periods.flatMap((p) => p.cells.map((c, i) => plot(c.value, i)));
  const paddedRate = rate && mode !== "Change";
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = Math.max(0.1, Math.ceil((high - low) / 4));
  const floor = paddedRate
    ? Math.max(0, Math.floor(low / 15) * 15 - 15)
    : low - step * 0.2;
  const ceiling = paddedRate
    ? Math.min(100, Math.max(15, Math.ceil(high / 15) * 15))
    : high + step * 0.2;
  const scale = rate ? 100 : Math.max(1, ceiling);
  const x = (year: number) =>
    78 + (396 * (year - periods[0].year)) / (last.year - periods[0].year || 1);
  const y = (value: number) => 170 - (152 * (value - floor)) / (ceiling - floor || 1);
  const delta = (a: number, b: number) => difference(a, b, rate, money);
  const compare = selected[0].name;
  const periodLabel = point.label + (money ? "" : " Census");
  const historicCensus = history && !money;
  const [notice, setNotice] = useState("");
  const gap = delta(point.cells[1].value, base);
  const origin =
    historicCensus && mode !== "Latest"
      ? "Central Bureau of Statistics 2011 and National Statistics Office 2021"
      : story.source;
  const span = mode === "Latest" ? periodLabel : periods[0].label + " to " + last.label;
  const citation = [
    story.title,
    selected.map((p) => p.name).join(", "),
    span,
    origin,
    story.url,
  ];
  async function cite() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("m", id);
      url.searchParams.set("view", mode);
      url.searchParams.delete("year");
      if (trend) url.searchParams.set("year", String(point.year));
      await navigator.clipboard.writeText([...citation, url.href].join(" · "));
      setNotice("Citation copied");
    } catch {
      setNotice(citation.join(" · "));
    }
  }
  return (
    <article className="cmp-chart">
      <header>
        <h2>
          {story.title}
          {id === "literacy_rate" ? " · ages 5+" : ""}
        </h2>
        <div className="cmp-chart-head">
          <span>{span}</span>
          <button onClick={() => onChange(id, mode === "Table" ? "History" : "Table")}>
            {mode === "Table" ? "Show as chart" : "Show as table"}
          </button>
        </div>
        {selected.length === 2 && mode === "Latest" && (
          <p className="cmp-gap">
            {"The gap between " +
              compare +
              " and " +
              selected[1].name +
              ", measured from " +
              compare +
              ", is " +
              gap}
          </p>
        )}
      </header>
      {trend && (
        <div className="cmp-history">
          <div className="cmp-tabs">
            <button
              aria-pressed={mode === "History"}
              onClick={() => onChange(id, "History", point.year)}
            >
              Figures
            </button>
            {canChange && (
              <button
                aria-pressed={mode === "Change"}
                onClick={() => onChange(id, "Change", point.year)}
              >
                % change
              </button>
            )}
            <button
              className="cmp-prev"
              aria-label="Earlier period"
              disabled={at === 0}
              onClick={() => setAt(at - 1)}
            >
              ←
            </button>
            <span>{point.label}</span>
            <button
              aria-label="Later period"
              disabled={at === periods.length - 1}
              onClick={() => setAt(at + 1)}
            >
              →
            </button>
          </div>
          <svg
            viewBox="0 0 500 190"
            role="img"
            aria-label={story.title + " over time. Values available in Table."}
            onPointerMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const target = (500 * (event.clientX - rect.left)) / rect.width;
              setAt(
                periods.reduce(
                  (best, p, i) =>
                    Math.abs(x(p.year) - target) <
                    Math.abs(x(periods[best].year) - target)
                      ? i
                      : best,
                  0,
                ),
              );
            }}
          >
            {[0, 1, 2, 3, 4].map((k) => {
              const tick = floor + ((ceiling - floor) * k) / 4;
              return (
                <g key={k}>
                  <path
                    d={"M78 " + y(tick) + "h396"}
                    stroke="#d3dee7"
                    strokeDasharray="2 4"
                  />
                  <text
                    x="68"
                    y={y(tick) + 5}
                    textAnchor="end"
                    fill="#4e6175"
                    fontSize="14"
                  >
                    {new Intl.NumberFormat("en", {
                      notation: "compact",
                      maximumFractionDigits: 1,
                    }).format(tick)}
                    {rate || mode === "Change" ? "%" : ""}
                  </text>
                </g>
              );
            })}
            <path
              d={"M" + x(point.year) + " 12v164"}
              stroke="#98aabc"
              strokeDasharray="3 3"
            />
            {selected.map((p, i) => (
              <g key={p.path}>
                <polyline
                  points={periods
                    .map((row) => x(row.year) + "," + y(plot(row.cells[i].value, i)))
                    .join(" ")}
                  fill="none"
                  stroke={colors[i]}
                  strokeDasharray={["none", "7 3", "3 3", "10 3 2 3", "2 5"][i]}
                  strokeWidth="2.5"
                />
                {periods.map((row) => (
                  <circle
                    key={row.year}
                    cx={x(row.year)}
                    cy={y(plot(row.cells[i].value, i))}
                    r={row === point ? 6 : 3.5}
                    fill={colors[i]}
                    stroke="white"
                  />
                ))}
              </g>
            ))}
          </svg>
          <input
            className="sr-only focus:not-sr-only"
            type="range"
            aria-label="Reference period"
            min={0}
            max={periods.length - 1}
            value={at}
            aria-valuetext={point.label}
            onChange={(e) => setAt(Number(e.target.value))}
          />
          <div className="cmp-ends">
            <span>{periods[0].label}</span>
            <span>{last.label}</span>
          </div>
        </div>
      )}
      {mode === "Table" ? (
        <div
          className="cmp-scroll"
          tabIndex={0}
          role="region"
          aria-label="Comparison values"
        >
          <table>
            <thead>
              <tr>
                <th>Period</th>
                {selected.map((p) => (
                  <th key={p.path}>{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((row) => (
                <tr key={row.year}>
                  <th>{row.label}</th>
                  {row.cells.map((c, i) => (
                    <td key={selected[i].path}>
                      {c.text}
                      {c.status && <small>{c.status}</small>}
                      {i > 0 && <small>{delta(c.value, row.cells[0].value)}</small>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cmp-values" aria-live="polite">
          <p className="cmp-eyebrow">
            {point === last && "Latest · "}
            {periodLabel} · {point.cells[0].status ?? story.status}
          </p>
          <p className="cmp-caption sr-only">Difference from {compare}</p>
          {selected.map((p, i) => {
            const cell = point.cells[i];
            const change = delta(cell.value, periods[0].cells[i].value);
            const comparison = i === 0 ? "Reference" : delta(cell.value, base);
            return (
              <div key={p.path} className="cmp-row">
                <span>
                  <i style={{ background: colors[i] }} />
                  {p.name}
                </span>
                <strong>{cell.text}</strong>
                {mode === "Latest" && (
                  <div className="cmp-track">
                    <div
                      style={{
                        width: (100 * cell.value) / scale + "%",
                        background: colors[i],
                      }}
                    />
                  </div>
                )}
                {trend && (
                  <small className="cmp-change">
                    Since {periods[0].label} · {change}
                  </small>
                )}
                <small>{comparison}</small>
                {cell.status && <small>{cell.status}</small>}
              </div>
            );
          })}
        </div>
      )}
      {mode === "Latest" && (
        <label className="cmp-ref">
          Reference
          <select
            value={selected[0].path}
            onChange={(e) => onReference(e.target.value)}
          >
            {selected.map((p) => (
              <option key={p.path} value={p.path}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {rate && (
        <p className="cmp-note">
          pp means percentage points. Percentages in brackets show relative change.
        </p>
      )}
      {historicCensus && mode !== "Latest" && (
        <p className="cmp-note">
          The 2011 census uses the later geographic boundaries.
        </p>
      )}
      <footer>
        {historicCensus && mode !== "Latest" && (
          <Link href="/datasets/#cbs-nphc-2011-local">CBS 2011</Link>
        )}
        <a href={story.url}>{story.source} ↗</a>
        <button onClick={cite}>Copy citation</button>
        <Link href={"/indicators/" + story.id.replaceAll("_", "-") + "/"}>
          Indicator →
        </Link>
      </footer>
      <p role="status">{notice}</p>
    </article>
  );
}

export function CompareStories(props: Props) {
  const { selected, requested, view, onChange } = props;
  const [group, setGroup] = useState("");
  const [local, setLocal] = useState<Place[]>([]);
  const [failed, setFailed] = useState(false);
  const needsLocal = selected.some((p) => p.path.split("/").length === 3);
  useEffect(() => {
    if (!needsLocal || local.length) return;
    import("@/generated/home-local.json")
      .then((m) => setLocal(m.default))
      .catch(() => setFailed(true));
  }, [needsLocal, local.length]);
  const rows = selected.map(
    (p) =>
      places.find((r) => r.path === p.path) ?? local.find((r) => r.path === p.path),
  );
  if (!rows.every((r): r is Place => !!r))
    return (
      <p role="status">
        {failed
          ? "Could not load local figures. Reload to try again."
          : "Loading local figures…"}
      </p>
    );
  const options = comparisons(rows);
  const item = options.find((s) => s.id === requested) ?? options[0];
  if (!item) return <p>No common figures for these places.</p>;
  const mixed = rows.some((r) => r.level === 3) && rows.some((r) => r.level !== 3);
  const topics = Array.from(new Set(options.map((s) => s.story.topic)));
  const overview = [
    "literacy_rate",
    "population",
    "households",
    "absent_population_abroad",
  ];
  const homeGroup = overview.includes(item.id) ? "Overview" : item.story.topic;
  const active = group === item.story.topic ? group : homeGroup;
  const key = rows.map((r) => r.id).join("/");
  return (
    <>
      {needsLocal && (
        <p className="comparison-note">Local census counts exclude institutions.</p>
      )}
      {mixed && (
        <p className="comparison-note">
          Population totals and household residents have different coverage. Population
          is omitted here.
        </p>
      )}
      <nav className="dn-levels" aria-label="Comparison topics">
        {["Overview", ...topics].map((t) => {
          const candidate = options.find((o) =>
            t === "Overview" ? overview.includes(o.id) : o.story.topic === t,
          );
          if (!candidate) return null;
          return (
            <button
              key={t}
              aria-pressed={t === active}
              onClick={() => {
                setGroup(t);
                onChange(candidate.id, "History");
              }}
            >
              {t}
            </button>
          );
        })}
      </nav>
      <p className="cmp-notice">
        Differences are relative to <strong>{selected[0].name}</strong>.
      </p>
      <div className="cmp-grid">
        <details className="cmp-choices">
          <summary>All measures</summary>
          <label htmlFor="cmp-measure">Compare by</label>
          <select
            id="cmp-measure"
            value={item.id}
            onChange={(e) => {
              setGroup("");
              onChange(e.target.value, view);
            }}
          >
            {topics.map((topic) => (
              <optgroup key={topic} label={topic}>
                {options
                  .filter((o) => o.story.topic === topic)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.story.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </details>
        {options
          .filter((o) =>
            active === "Overview" ? overview.includes(o.id) : o.story.topic === active,
          )
          .map((o) => (
            <Chart
              key={key + o.id}
              item={o}
              {...props}
              view={o === item ? view : "History"}
              year={o === item ? props.year : null}
            />
          ))}
      </div>
      <details className="cmp-all">
        <summary>All shared indicators · Latest common periods</summary>
        <p className="cmp-note">
          Mixed reference periods. Each row shows its own period and status.
        </p>
        <div
          className="cmp-scroll"
          role="region"
          aria-label="All shared indicators"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Indicator</th>
                {selected.map((p) => (
                  <th key={p.path}>{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {options.map((o) => {
                const last = o.periods[o.periods.length - 1];
                return (
                  <tr key={o.id}>
                    <th>
                      <button
                        onClick={() => {
                          onChange(o.id, "Latest");
                          document.querySelector(".cmp-grid")?.scrollIntoView();
                        }}
                      >
                        {o.story.title}
                      </button>
                      <small>
                        {last.label} · {last.cells[0].status ?? o.story.status}
                      </small>
                      <a href={o.story.url}>{o.story.source} ↗</a>
                    </th>
                    {last.cells.map((c, i) => (
                      <td key={selected[i].path}>{c.text}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
