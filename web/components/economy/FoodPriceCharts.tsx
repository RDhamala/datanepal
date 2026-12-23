"use client";

import { useState } from "react";
import { formatTicks, niceAxis } from "@/lib/chart-scale";
import type { Food } from "@/lib/food-prices";
import { monthName } from "@/lib/months";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { readerBlue } from "@/components/kit/topic";

type Series = Record<string, (number | null)[]>;
type Latest = Record<string, number | null>;

const SOURCE = "World Food Programme";
const STATUS = "Collected prices";
/** Shown before the rest: what most kitchens buy every week. */
const STAPLES = [
  "rice_coarse",
  "rice_medium_grain",
  "wheat_flour",
  "lentils_broken",
  "potatoes_red",
  "oil_mustard",
  "milk",
  "eggs",
];
const rs = (v: number) =>
  `Rs ${v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 2 : 0 })}`;
const per = (v: number, f: Food) => `${rs(v)} per ${f.per}`;

function yearOn(values: (number | null)[], i: number) {
  const [now, then] = [values[i], values[i - 12]];
  if (now == null || then == null) return null;
  const pct = Math.round((100 * (now - then)) / then);
  return pct === 0
    ? "about the same as a year earlier"
    : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than a year earlier`;
}

function FoodSelect({
  foods,
  value,
  onChange,
}: {
  foods: Food[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="dn-chart dn-food">
      <label>
        Food{" "}
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {foods.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

const pick = (foods: Food[], id: string) => foods.find((f) => f.id === id) ?? foods[0];

export type TownRow = {
  name: string;
  /** Where the town is, when its local government has another name. */
  within: string;
  href: string;
  latest: Latest;
};

/** One food in every town, dearest first. */
export function TownPrices({
  foods,
  towns,
  middle,
  month,
  where,
  about,
}: {
  foods: Food[];
  towns: TownRow[];
  middle: Latest;
  month: string;
  where?: string;
  about: React.ReactNode;
}) {
  const [id, setId] = useState(foods[0].id);
  const food = pick(foods, id);
  const mid = middle[food.id];
  const rows = towns
    .flatMap((t) => {
      const value = t.latest[food.id];
      return value == null ? [] : [{ ...t, value }];
    })
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "en"));
  const unpriced = towns.filter((t) => t.latest[food.id] == null).map((t) => t.name);
  const max = niceAxis(0, Math.max(mid ?? 0, ...rows.map((r) => r.value))).hi || 1;
  const at = (v: number) => `${Math.round((v / max) * 1000) / 10}%`;
  const [top, end] = [rows[0], rows.at(-1)];
  const title = `${food.name} by town${where ? `, ${where}` : ""}, ${monthName(month)}`;
  return (
    <ChartFrame
      title={title}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      finding={
        top && end && top.value > end.value
          ? `${per(top.value, food)} in ${top.name}, the dearest, and ${rs(end.value)} in ${end.name}, the cheapest.`
          : undefined
      }
      controls={<FoodSelect foods={foods} value={food.id} onChange={setId} />}
      about={about}
      table={
        <KitTable
          caption={title}
          columns={[
            { label: "Town" },
            { label: "Local government" },
            { label: `Rs per ${food.per}`, numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: r.name,
            cells: [r.name, r.within || r.name, r.value.toLocaleString("en-US")],
          }))}
        />
      }
    >
      <div className={rows.length > 10 ? "dn-chart dn-ranges-wide" : "dn-chart"}>
        {mid != null && (
          <p className="dn-note">
            Dashed line: {rs(mid)}, the middle price across all the towns surveyed.
          </p>
        )}
        <ol className="dn-ranges" aria-label={title}>
          {rows.map((r) => (
            <li key={r.name}>
              <span>
                <Link href={r.href}>{r.name}</Link>
                {r.within && <small>in {r.within}</small>}
              </span>
              <span>
                <strong>{rs(r.value)}</strong>
              </span>
              <span data-track aria-hidden="true">
                <i style={{ left: 0, width: at(r.value) }} />
                {mid != null && <em style={{ left: at(mid) }} />}
                <b style={{ left: at(r.value) }} />
              </span>
            </li>
          ))}
        </ol>
        <p className="dn-axis" aria-hidden="true">
          <span>Rs 0</span>
          <span>{rs(max)}</span>
        </p>
        {unpriced.length > 0 && (
          <p className="dn-note">
            No price for {food.name} this month: {unpriced.join(", ")}.
          </p>
        )}
      </div>
    </ChartFrame>
  );
}

/** Every food in one town, placed between the cheapest and dearest town. */
export function TownBasket({
  town,
  foods,
  prices,
  low,
  middle,
  high,
  months,
  about,
}: {
  town: string;
  foods: Food[];
  prices: Series;
  low: Latest;
  middle: Latest;
  high: Latest;
  months: string[];
  about: React.ReactNode;
}) {
  const last = months.length - 1;
  const rows = foods.map((food) => ({
    food,
    value: prices[food.id][last],
    change: yearOn(prices[food.id], last),
    low: low[food.id] ?? 0,
    mid: middle[food.id] ?? 0,
    high: high[food.id] ?? 0,
  }));
  const priced = rows.filter((r) => r.value != null);
  const more = priced.filter((r) => r.value! > r.mid).length;
  const less = priced.filter((r) => r.value! < r.mid).length;
  const title = `Food prices in ${town}, ${monthName(months[last])}`;
  const draw = (list: typeof rows) => (
    <ul className="dn-ranges dn-basket">
      {list.map(({ food, value, change, ...r }) => {
        const at = (v: number) =>
          `${r.high > r.low ? Math.round(((v - r.low) / (r.high - r.low)) * 1000) / 10 : 50}%`;
        return (
          <li key={food.id}>
            <span>
              {food.name}
              {change && <small>{change}</small>}
            </span>
            <span>
              <strong>{value == null ? "Not priced" : rs(value)}</strong>
              {value != null && <small>per {food.per}</small>}
            </span>
            <span data-track aria-hidden="true">
              <i style={{ left: 0, width: "100%" }} />
              <em style={{ left: at(r.mid) }} />
              {value != null && <b style={{ left: at(value) }} />}
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <ChartFrame
      title={title}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      finding={`Of ${priced.length} foods priced, ${more} cost more than the middle price across the towns surveyed and ${less} cost less.`}
      about={about}
      table={
        <KitTable
          caption={`${title}, in rupees`}
          minWidth="min-w-[34rem]"
          columns={[
            { label: "Food" },
            { label: "Sold by" },
            { label: `${town} (Rs)`, numeric: true },
            { label: "Cheapest town", numeric: true },
            { label: "Middle", numeric: true },
            { label: "Dearest town", numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: r.food.id,
            cells: [
              r.food.name,
              r.food.per,
              r.value?.toLocaleString("en-US") ?? "—",
              r.low.toLocaleString("en-US"),
              r.mid.toLocaleString("en-US"),
              r.high.toLocaleString("en-US"),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note">
          Each bar runs from the cheapest town surveyed to the dearest. Dot: {town}.
          Dashed line: the middle price.
        </p>
        {draw(rows.filter((r) => STAPLES.includes(r.food.id)))}
        <details>
          <summary className="profile-summary">
            Show the other {rows.length - STAPLES.length} foods
          </summary>
          {draw(rows.filter((r) => !STAPLES.includes(r.food.id)))}
        </details>
      </div>
    </ChartFrame>
  );
}

/** One food month by month: a town against the middle, or the middle in its range. */
export function PriceHistory({
  foods,
  months,
  town,
  prices,
  middle,
  low,
  high,
  about,
}: {
  foods: Food[];
  months: string[];
  /** With a town, `prices` is the drawn line and the middle is dashed. */
  town?: string;
  prices?: Series;
  middle: Series;
  low?: Series;
  high?: Series;
  about: React.ReactNode;
}) {
  const [id, setId] = useState(foods[0].id);
  const food = pick(foods, id);
  const main = (prices ?? middle)[food.id];
  const mid = middle[food.id];
  const newest = main.findLastIndex((v) => v != null);
  const first = main.findIndex((v) => v != null);
  const change = newest >= 0 ? yearOn(main, newest) : null;
  const subject = town ? `in ${town}` : "in the middle of the towns surveyed";
  return (
    <ChartFrame
      title={`${food.name} month by month${town ? `, ${town}` : ""}`}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      finding={
        newest >= 0
          ? `${per(main[newest]!, food)} ${subject} in ${monthName(months[newest])}${change ? `, ${change}` : ""}.`
          : undefined
      }
      controls={<FoodSelect foods={foods} value={food.id} onChange={setId} />}
      about={about}
      table={
        <KitTable
          caption={`${food.name}, Rs per ${food.per}, by month`}
          columns={[
            { label: "Month" },
            ...(town ? [{ label: town, numeric: true }] : []),
            { label: "Middle price", numeric: true },
            ...(low ? [{ label: "Cheapest town", numeric: true }] : []),
            ...(high ? [{ label: "Dearest town", numeric: true }] : []),
          ]}
          rows={months
            .map((m, i) => ({
              key: m,
              cells: [
                monthName(m),
                ...[town ? main : null, mid, low?.[food.id], high?.[food.id]]
                  .filter((s) => s != null)
                  .map((s) => s[i]?.toLocaleString("en-US") ?? "—"),
              ],
            }))
            .slice(Math.max(first, 0))
            .reverse()}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note">
          {town
            ? `Solid line: ${town}. Dashed line: the middle price across the towns surveyed.`
            : "Line: the middle price. Shaded: from the cheapest town to the dearest."}{" "}
          Breaks are months with no price.
        </p>
        {newest >= 0 && (
          <MonthLine
            key={food.id}
            name={`${food.name}, Rs per ${food.per}`}
            months={months}
            main={main}
            dashed={town ? mid : undefined}
            low={low?.[food.id]}
            high={high?.[food.id]}
            start={first}
          />
        )}
      </div>
    </ChartFrame>
  );
}

const [left, right, top, base] = [64, 422, 24, 189];

function MonthLine({
  name,
  months: allMonths,
  main: allMain,
  dashed: allDashed,
  low: allLow,
  high: allHigh,
  start,
}: {
  name: string;
  months: string[];
  main: (number | null)[];
  dashed?: (number | null)[];
  low?: (number | null)[];
  high?: (number | null)[];
  /** The first month priced. Three foods joined the survey in 2026. */
  start: number;
}) {
  const [months, main, dashed, low, high] = [
    allMonths.slice(start),
    allMain.slice(start),
    allDashed?.slice(start),
    allLow?.slice(start),
    allHigh?.slice(start),
  ];
  const last = months.length - 1;
  const [at, setAt] = useState(() => main.findLastIndex((v) => v != null));
  const seen = [main, dashed, high].flatMap((s) => s ?? []).filter((v) => v != null);
  const axis = niceAxis(0, Math.max(...seen), 5);
  const labels = formatTicks(axis.ticks);
  const x = (i: number) => left + ((right - left) * i) / (last || 1);
  const y = (v: number) => base - ((base - top) * v) / (axis.hi || 1);
  const n = (v: number) => Math.round(v * 10) / 10;
  const line = (s: (number | null)[]) =>
    s
      .map((v, i) =>
        v == null ? "" : `${i && s[i - 1] != null ? "L" : "M"}${n(x(i))} ${n(y(v))}`,
      )
      .join("");
  // One closed shape per unbroken run of months.
  const band = () => {
    if (!low || !high) return "";
    let d = "";
    for (let i = 0; i <= last; i++) {
      if (low[i] == null) continue;
      let j = i;
      while (j < last && low[j + 1] != null) j++;
      const run = Array.from({ length: j - i + 1 }, (_, k) => i + k);
      const up = run.map((k) => `${n(x(k))} ${n(y(high[k]!))}`);
      const down = run.reverse().map((k) => `${n(x(k))} ${n(y(low[k]!))}`);
      d += `M${[...up, ...down].join("L")}Z`;
      i = j;
    }
    return d;
  };
  const value = main[at];
  const text = value == null ? "No price" : rs(value);
  const extra =
    low && high && low[at] != null
      ? `${rs(low[at]!)} to ${rs(high[at]!)} across the towns`
      : dashed?.[at] != null
        ? `Middle price ${rs(dashed[at]!)}`
        : "";
  // Januaries, thinned to what fits; a short series labels its ends instead.
  const years = months.flatMap((m, i) => (m.endsWith("-01") ? [i] : []));
  const step = Math.ceil(years.length / 5);
  const ticks =
    years.length > 1
      ? years.filter((_, i) => i % step === 0).map((i) => [i, months[i].slice(0, 4)])
      : [
          [0, monthName(months[0], true)],
          [last, monthName(months[last], true)],
        ];
  function key(e: React.KeyboardEvent) {
    const next = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      PageDown: at - 12,
      PageUp: at + 12,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(last, next)));
  }
  return (
    <div className="dn-time">
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${name}, by month`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={at}
        aria-valuetext={`${monthName(months[at])}, ${text}${extra ? `, ${extra}` : ""}`}
        onKeyDown={key}
      >
        <svg
          viewBox="-14 0 478 230"
          aria-hidden="true"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const target = (478 * (e.clientX - box.left)) / box.width - 14;
            const i = Math.round(((target - left) / (right - left)) * last);
            setAt(Math.max(0, Math.min(last, i)));
          }}
        >
          <path d={band()} fill="#dce9f6" />
          {axis.ticks.map((t, i) => (
            <g key={t}>
              <line
                x1="57"
                x2="443"
                y1={y(t)}
                y2={y(t)}
                stroke={t ? "#dfe3e8" : "#4e6175"}
                strokeDasharray={t ? "2 4" : undefined}
              />
              <text x="47" y={y(t) + 5} textAnchor="end">
                {labels[i]}
              </text>
            </g>
          ))}
          {dashed && (
            <path
              d={line(dashed)}
              fill="none"
              stroke="#4e6175"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
          )}
          <path
            d={line(main)}
            fill="none"
            stroke={readerBlue}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {main.map((v, i) =>
            // A month priced alone has no line to sit on.
            v != null && main[i - 1] == null && main[i + 1] == null ? (
              <circle key={i} cx={x(i)} cy={y(v)} r="2" fill={readerBlue} />
            ) : null,
          )}
          {ticks.map(([i, label]) => (
            <text key={i} x={x(Number(i))} y="216" textAnchor="middle">
              {label}
            </text>
          ))}
          <line
            x1={x(at)}
            x2={x(at)}
            y1={top}
            y2={base}
            stroke="#bb2440"
            strokeDasharray="3 4"
          />
          {value != null && (
            <circle
              cx={x(at)}
              cy={y(value)}
              r="6"
              fill="#bb2440"
              stroke="white"
              strokeWidth="2"
            />
          )}
        </svg>
      </div>
      <div className="dn-scrub">
        <button
          type="button"
          aria-label="Previous month"
          disabled={at === 0}
          onClick={() => setAt(at - 1)}
        >
          ←
        </button>
        <div aria-live="polite">
          {monthName(months[at])} · <b>{text}</b>
          <small>{extra}</small>
        </div>
        <button
          type="button"
          aria-label="Next month"
          disabled={at === last}
          onClick={() => setAt(at + 1)}
        >
          →
        </button>
      </div>
    </div>
  );
}
