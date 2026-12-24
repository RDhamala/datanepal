import { useEffect, useRef, useState, type ReactNode } from "react";
import { type Place, type Story } from "@/lib/place-stories";

const icons = {
  Home: "M3 10l9-8 9 8v11h-6v-8H9v8H3Z",
  Explore: "M12 2a10 10 0 1 0 .01 0M16 8l-2.7 5.3L8 16l2.7-5.3Z",
  Compare: "M3 21h18M5 17V9h5v8M14 17V3h5v14",
  Sources: "M5 2h10l4 4v16H5ZM14 2v5h5M9 11h6M9 15h6",
};

function icon(title: keyof typeof icons) {
  return (
    <>
      <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
        <path d={icons[title]} fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
      {title}
    </>
  );
}

type NavProps = {
  place: Place;
  home: () => void;
  explore: () => void;
};

export function MobileNav({ place, home, explore }: NavProps) {
  return (
    <nav className="dn-bottom" aria-label="Mobile navigation">
      <button onClick={home}>{icon("Home")}</button>
      <button onClick={explore}>{icon("Explore")}</button>
      <a href={"/compare/?p=" + place.path}>{icon("Compare")}</a>
      <a href="/datasets/">{icon("Sources")}</a>
    </nav>
  );
}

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
  return n >= 1e12 ? (n / 1e12).toFixed(2) + " tn" : (n / 1e9).toFixed(1) + " bn";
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
