import { useEffect, useRef, useState, type ReactNode } from "react";
import { type Place, type Story } from "@/lib/place-stories";

type FigureProps = {
  /** Whether the screen is a phone. The picker is filled in only then. */
  open: boolean;
  place: Place;
  stories: Story[];
  highlights: Story[];
  story: Story;
  select: (s: Story) => void;
  storyKey: (s: Story) => string;
  figure: (s: Story) => ReactNode;
};

function label(s: Story) {
  return s.id === "gdp_current_npr" ? "GDP" : s.title;
}

function period(s: Story) {
  return s.period.replace(/^FY .*\((.*)\)$/, "FY $1");
}

function value(s: Story) {
  if (s.id !== "gdp_current_npr") return s.text;
  const n = s.points.at(-1)!.value;
  // GDP is in rupees: "Rs 5.70 trillion", as the budget is written.
  return n >= 1e12
    ? "Rs " + (n / 1e12).toFixed(2) + " trillion"
    : "Rs " + (n / 1e9).toFixed(1) + " billion";
}

export function MobileFigures({
  open: ready,
  place,
  stories,
  highlights,
  story,
  select,
  storyKey,
  figure,
}: FigureProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const ordered = Array.from(new Set([...highlights, ...stories]));
  const topics = Array.from(new Set(ordered.map((s) => s.topic)));
  const matches = ordered.filter((s) =>
    [s.title, s.topic, s.period, s.id.replaceAll("_", " ")]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const active = storyKey(story);
  useEffect(() => {
    const row = rail.current;
    const item = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && item) {
      row.scrollLeft = item.offsetLeft - (row.clientWidth - item.clientWidth) / 2;
    }
  }, [active]);
  function open() {
    setQuery("");
    dialog.current?.showModal();
  }
  return (
    <div className="dn-phone">
      <div className="dn-between dn-glance">
        <h2>{place.level ? place.name : "Nepal"} at a glance</h2>
        <a href={"/compare/?p=" + place.path}>Compare ›</a>
      </div>
      <div className="dn-facts">
        {highlights.slice(0, 4).map((s) => (
          <button key={storyKey(s)} onClick={() => select(s)}>
            <span>
              {label(s)}
              {s.id === "gdp_current_npr" && " · NPR"} ↗
            </span>
            <strong>{value(s)}</strong>
            <small>
              {period(s)}
              {s.status.toLowerCase().includes("provisional") && " · Provisional"}
            </small>
            {s.secondary && <small>{s.secondary}</small>}
          </button>
        ))}
      </div>
      <div className="dn-between" id="mobile-reader">
        <h2>{place.level ? "Indicators" : "National indicators"}</h2>
        <a href="#atlas">↑ Map</a>
      </div>
      <div className="dn-rail" ref={rail}>
        {ordered.map((s) => (
          <button
            key={storyKey(s)}
            aria-pressed={s === story}
            onClick={() => select(s)}
          >
            {label(s)}
          </button>
        ))}
      </div>
      <button className="dn-choose" aria-haspopup="dialog" onClick={open}>
        Choose an indicator <span>{ordered.length} available ⌄</span>
      </button>
      <dialog ref={dialog} className="dn-sheet" aria-label="Choose an indicator">
        <div className="dn-between">
          <h2>Choose an indicator</h2>
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <input
          type="search"
          aria-label="Search indicators"
          placeholder="Search indicators"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="dn-results">
          {ready && !matches.length && <p>No matches. Try a shorter name.</p>}
          {(ready ? ["Key figures", ...topics] : []).map((topic) => {
            const rows = matches.filter((s) =>
              highlights.slice(0, 4).includes(s)
                ? topic === "Key figures"
                : s.topic === topic,
            );
            if (!rows.length) return null;
            return (
              <section key={topic}>
                <h3 className="dn-kicker">{topic}</h3>
                {rows.map((s) => (
                  <button
                    key={storyKey(s)}
                    aria-pressed={s === story}
                    onClick={() => {
                      dialog.current?.close();
                      select(s);
                    }}
                  >
                    <span>
                      {s.title}
                      <small>{period(s)}</small>
                    </span>
                    <strong>{s.id === "gdp_current_npr" ? value(s) : figure(s)}</strong>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      </dialog>
    </div>
  );
}
