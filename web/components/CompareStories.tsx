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
const modes = ["Latest", "History", "Table"];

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
    if (at !== i) onChange(id, "History", periods[i].year);
  };
  const history = periods.length > 1;
  const mode =
    modes.includes(view) && !(view === "History" && !history) ? view : "Latest";
  const point = mode === "History" ? periods[at] : last;
  const rate = story.status === "Rate";
  const money = Boolean(last.cells[0].label);

  const base = point.cells[0].value;
  const values = periods.flatMap((p) => p.cells.map((c) => c.value));
  const allCells = periods.flatMap((p) => p.cells);
  const limits = [...allCells].sort((a, b) => a.value - b.value);
  const floor = Math.min(...values);
  const ceiling = Math.max(...values);
  const scale = rate ? 100 : Math.max(1, ceiling);
  const x = (year: number) =>
    12 + (476 * (year - periods[0].year)) / (last.year - periods[0].year || 1);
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
      if (mode === "History") url.searchParams.set("year", String(point.year));
      await navigator.clipboard.writeText([...citation, url.href].join(" · "));
      setNotice("Citation copied");
    } catch {
      setNotice(citation.join(" · "));
    }
  }
  return (
    <article className="cmp-chart">
      <header>
        <p className="cmp-eyebrow">
          {periodLabel} · {point.cells[0].status ?? story.status}
        </p>
        <h2>{story.title}</h2>
        <p>{story.note}</p>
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
      <div className="cmp-tabs">
        {modes
          .filter((v) => history || v !== "History")
          .map((v) => (
            <button key={v} aria-pressed={mode === v} onClick={() => onChange(id, v)}>
              {v}
            </button>
          ))}
      </div>
      {mode === "History" && (
        <div className="cmp-history">
          <div className="cmp-ends">
            <span>
              Range · {limits[0].text} to {limits[limits.length - 1].text}
            </span>
            <strong>{point.label}</strong>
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
            {[18, 56, 94, 132, 170].map((row) => (
              <path d={"M12 " + row + "h476"} stroke="#d3dee7" key={row} />
            ))}
            {selected.map((p, i) => (
              <g key={p.path}>
                <polyline
                  points={periods
                    .map((row) => x(row.year) + "," + y(row.cells[i].value))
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
                    cy={y(row.cells[i].value)}
                    r={row === point ? 6 : 3.5}
                    fill={colors[i]}
                    stroke="white"
                  />
                ))}
              </g>
            ))}
          </svg>
          <input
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
          <p className="cmp-caption">
            {mode === "History"
              ? "Change since " + periods[0].label + " · Difference from " + compare
              : "Difference from " + compare}
          </p>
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
                <small>
                  {mode === "History" ? change + " · " + comparison : comparison}
                </small>
                {cell.status && <small>{cell.status}</small>}
              </div>
            );
          })}
        </div>
      )}
      {mode !== "History" && (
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
      <div className="cmp-grid">
        <div className="cmp-choices">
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
        </div>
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
