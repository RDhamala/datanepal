"use client";

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/kit/Link";
import {
  headingOf,
  isLevel,
  mapBreaks,
  rankAll,
  selectRows,
  valueText,
  type Order,
  type RankData,
  type RankedPlace,
  type RankMeasure,
  type RankPlaces,
} from "@/lib/rankings";

/*
  All 753 local governments, sorted by whichever indicator a reader picks.

  The first rows are in the page as it arrives. The places and the chosen
  indicator's figures follow as two private files, so a phone downloads the
  one indicator it is showing and never all of them. The choice lives in the
  address (?m= indicator, &c= category, &in= province, &sort=), read after
  mount because a static page has no server to read it.
*/

// Only some lists have a map, so its code comes with the first one that does.
const RankingsMap = dynamic(() =>
  import("@/components/RankingsMap").then((m) => m.RankingsMap),
);

type View = { m: string; c: string; province: string; order: Order };
export type RankSeed = {
  rows: RankedPlace[];
  ranked: number;
  top: number;
  nepal: number;
};

const FIRST = 25;
const ORDERS: [Order, string][] = [
  ["high", "Highest first"],
  ["low", "Lowest first"],
  ["az", "A–Z"],
];
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Rankings({
  measures,
  provinces,
  seed,
}: {
  measures: RankMeasure[];
  provinces: RankPlaces["provinces"];
  seed: RankSeed;
}) {
  const start = measures.find((m) => m.id === "literacy_rate")!;
  const [view, setView] = useState<View>({
    m: start.id,
    c: start.first,
    province: "",
    order: "high",
  });
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [places, setPlaces] = useState<RankPlaces | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; data: RankData } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useBeforePaint(() => {
    const params = new URLSearchParams(window.location.search);
    const m = measures.find((x) => x.id === params.get("m")) ?? start;
    const c = m.options.find((o) => o.id === params.get("c"))?.id ?? m.first;
    const province = provinces.find(([slug]) => slug === params.get("in"))?.[0] ?? "";
    const order = ORDERS.find(([id]) => id === params.get("sort"))?.[0] ?? "high";
    setView({ m: m.id, c, province, order });
    document.getElementById("rankings-wait")?.remove();
    // The address is read once. Later changes start here and are written to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let stale = false;
    setFailed(false);
    Promise.all([
      import("@/generated/rankings/places.json"),
      import(`@/generated/rankings/${view.m}.json`),
    ]).then(
      ([p, d]) => {
        if (stale) return;
        setPlaces(p.default as unknown as RankPlaces);
        setLoaded({ id: view.m, data: d.default as RankData });
      },
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
    };
  }, [view.m, attempt]);

  const change = (next: Partial<View>) => {
    const to = { ...view, ...next };
    setView(to);
    setAll(false);
    const params = new URLSearchParams({ m: to.m });
    if (to.c !== measures.find((x) => x.id === to.m)!.first) params.set("c", to.c);
    if (to.province) params.set("in", to.province);
    if (to.order !== "high") params.set("sort", to.order);
    window.history.replaceState(null, "", "?" + params);
  };

  const measure = measures.find((x) => x.id === view.m)!;
  const option = measure.options.findIndex((o) => o.id === view.c);
  const ready = places && loaded?.id === view.m ? loaded.data : null;
  const result = useMemo(
    () => (places && ready ? rankAll(places, ready, option) : null),
    [places, ready, option],
  );
  const rows = useMemo(
    () =>
      places && result ? selectRows(places, result.rows, { ...view, query }) : null,
    [places, result, view, query],
  );
  // The rows in the HTML stand until the figures arrive, and only while they
  // are what the controls say.
  const seeded =
    view.m === start.id &&
    view.c === start.first &&
    !view.province &&
    view.order === "high";
  const summary = result ?? (seeded ? seed : null);
  const list = rows ?? (seeded && !query ? seed.rows : null);
  const count = rows?.length ?? places?.locals.length ?? 753;
  const visible = list?.slice(0, all ? undefined : FIRST) ?? [];

  const text = (value: number) => valueText(measure.unit, value);
  const share = measure.unit === "share" || measure.unit === "percent";
  // A total for Nepal is no yardstick for one local government; a share or an
  // amount per person is.
  const reference = summary && (share || view.c === "person") ? summary.nepal : null;
  const width = (value: number) =>
    summary?.top ? `${((100 * value) / summary.top).toFixed(2)}%` : "0%";
  const absent = (result?.rows ?? []).filter(
    (r) =>
      r.value === undefined &&
      (!view.province || r.href.startsWith(`/np/${view.province}/`)),
  ).length;
  // Groups under ten people are folded by the source; small shares by us.
  const few = ready?.least ? `Fewer than ${ready.least}` : "Fewer than 10";
  const breaks = useMemo(
    () =>
      result && (measure.group || (share && isLevel(result.rows)))
        ? mapBreaks(measure, result.rows)
        : null,
    [result, measure, share],
  );
  const provinceName = provinces.find(([slug]) => slug === view.province)?.[1];
  const topics = [...new Set(measures.map((m) => m.topic))];

  return (
    <div className="rankings">
      <div className="rankings-controls">
        <label className="rankings-indicator">
          <span>Indicator</span>
          <select
            value={view.m}
            onChange={(e) => {
              const next = measures.find((m) => m.id === e.target.value)!;
              change({ m: next.id, c: next.first });
            }}
          >
            {topics.map((topic) => (
              <optgroup label={topic} key={topic}>
                {measures
                  .filter((m) => m.topic === topic)
                  .map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        {measure.options.length > 1 && (
          <label className="rankings-option">
            <span>Show</span>
            <select value={view.c} onChange={(e) => change({ c: e.target.value })}>
              {measure.options.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>Sort</span>
          <select
            value={view.order}
            onChange={(e) => change({ order: e.target.value as Order })}
          >
            {ORDERS.map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Province</span>
          <select
            value={view.province}
            onChange={(e) => change({ province: e.target.value })}
          >
            <option value="">All Nepal</option>
            {provinces.map(([slug, name]) => (
              <option value={slug} key={slug}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="rankings-find">
          <span>Find</span>
          <input
            type="search"
            value={query}
            placeholder="Place or district"
            autoComplete="off"
            onChange={(e) => {
              setQuery(e.target.value);
              setAll(false);
            }}
          />
        </label>
      </div>

      <div className="rankings-head">
        <h2>{headingOf(measure, measure.options[option])}</h2>
        <p>
          {measure.base && `Share of ${measure.base} · `}
          {measure.period}
        </p>
        {summary && (
          <p>
            Nepal <strong>{text(summary.nepal)}</strong>
            {reference !== null && (
              <span className="rankings-key">
                <i aria-hidden="true" /> marked on each bar
              </span>
            )}
          </p>
        )}
      </div>

      <p className="sr-only" role="status">
        {rows &&
          `${rows.length} local governments${provinceName ? " in " + provinceName : ""}, ${
            ORDERS.find(([id]) => id === view.order)![1]
          }`}
      </p>

      {!failed && result && breaks && (
        <RankingsMap
          rows={result.rows}
          breaks={breaks}
          province={view.province}
          few={few}
          text={text}
        />
      )}

      {failed ? (
        <p className="rankings-empty">
          The figures could not load.{" "}
          <button type="button" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </p>
      ) : !list ? (
        <p className="rankings-empty rankings-loading">Loading figures…</p>
      ) : list.length === 0 ? (
        <p className="rankings-empty">
          No local government matches “{query}”
          {provinceName ? ` in ${provinceName}` : ""}.
        </p>
      ) : (
        <ol
          className="rankings-list"
          data-group={measure.group || undefined}
          aria-label={
            measure.group ? "Local governments by share" : "Local governments, ranked"
          }
        >
          {visible.map((r) => (
            <li key={r.href}>
              <Link href={r.href}>
                {!measure.group && (
                  <span className="rankings-n">
                    {r.rank !== undefined && <span className="sr-only">Rank </span>}
                    {r.rank ?? "–"}
                    {r.joint && <small>joint</small>}
                  </span>
                )}
                <span className="rankings-name">
                  {r.name}
                  <small>{r.where}</small>
                </span>
                <span className="rankings-bar" aria-hidden="true">
                  <i style={{ width: width(r.value ?? 0) }} />
                  {reference !== null && <b style={{ left: width(reference) }} />}
                </span>
                <strong>{r.value === undefined ? few : text(r.value)}</strong>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {list && count > FIRST && !failed && (
        <button
          type="button"
          className="dn-cta dn-cta-wide"
          disabled={!rows}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? `Show the first ${FIRST}` : `Show all ${count} local governments`}
        </button>
      )}
      {absent > 0 && (
        <p className="rankings-note">
          {provinceName && `In ${provinceName}, `}
          {absent} {absent === 1 ? "local government has" : "local governments have"}{" "}
          fewer than{" "}
          {ready?.least ? `${ready.least} ${measure.base}` : "10 people in this group"}{" "}
          and {absent === 1 ? "is" : "are"} not {measure.group ? "listed" : "ranked"}.
        </p>
      )}
    </div>
  );
}
