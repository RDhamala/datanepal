"use client";

import { useEffect, useState } from "react";
import { niceAxis } from "@/lib/chart-scale";
import { againstNepal } from "@/lib/estimate";
import {
  display,
  number,
  percent,
  povertyOf,
  rangeText,
  type Place,
} from "@/lib/place-stories";
import { wardFigures, wardMeasures, type WardRow } from "@/lib/wards";
import { PartList, share } from "./parts";
import { DataTable } from "./table";
import { signed } from "./time";

/* Estimates with their likely ranges, and one figure across a local
   government's wards. Both wait behind a tab, so the first load leaves them
   out. */

/**
 * Poverty rates, each with its likely range as a bar and the estimate as a dot
 * (ADR-0017). The rows are ordered but not numbered, because neighbours whose
 * ranges overlap cannot be ranked with confidence.
 */
export function Poverty({
  place,
  nepal,
  pick,
  table,
  list,
  lineage,
}: {
  place: Place;
  nepal: Place;
  pick: (p: Place) => void;
  table: boolean;
  list: Place[];
  /** The place and the areas it belongs to, in that order. */
  lineage: boolean;
}) {
  const country = povertyOf(nepal);
  const rows = list.map((p) => ({
    place: p,
    name: p.level === 2 ? p.name + " District" : p.name,
    rate: povertyOf(p),
  }));
  if (!lineage) rows.sort((a, b) => b.rate.value - a.rate.value);
  const top = Math.max(country.high, ...rows.map((r) => r.rate.high));
  const max = Math.min(100, Math.ceil(top / 10) * 10);
  const at = (v: number) => (100 * v) / max + "%";
  const link = (p: Place, name: string) => (
    <button
      type="button"
      aria-current={p.id === place.id ? "true" : undefined}
      onClick={() => pick(p)}
    >
      {name}
    </button>
  );
  const standing = againstNepal(povertyOf(place), country);
  const finding = !lineage
    ? "Where two ranges overlap, the difference between the places may not be real."
    : standing === "unclear"
      ? `The likely range overlaps Nepal’s, so ${place.name} is not clearly above or below the national rate.`
      : `Even allowing for the margin of error, ${place.name} is ${standing} Nepal’s rate.`;
  return (
    <>
      <p className="dn-read">{finding}</p>
      {table ? (
        <DataTable
          head={["Place", "Estimate", "Likely range", "Method"]}
          rows={rows.map((r) => [
            link(r.place, r.name),
            r.rate.value.toFixed(1) + "%",
            rangeText(r.rate),
            r.place.level < 2 ? "Survey" : "Modelled",
          ])}
        />
      ) : (
        <>
          <ul className="dn-ranges">
            {rows.map(({ place: p, name, rate }) => (
              <li key={p.id}>
                {link(p, name)}
                <span>
                  <strong>{rate.value.toFixed(1)}%</strong>{" "}
                  <small>{rangeText(rate)}</small>
                </span>
                <span data-track aria-hidden="true">
                  <i style={{ left: at(rate.low), width: at(rate.high - rate.low) }} />
                  <em style={{ left: at(country.value) }} />
                  <b style={{ left: at(rate.value) }} />
                </span>
              </li>
            ))}
          </ul>
          <p className="dn-axis" aria-hidden="true">
            <span>0%</span>
            <span>{max}%</span>
          </p>
          <p className="dn-note">
            Dot: estimate. Bar: likely range. Dashed line: Nepal,{" "}
            {country.value.toFixed(1)}%.
          </p>
        </>
      )}
    </>
  );
}

function useWards(place: Place) {
  const [state, setState] = useState<{ rows?: WardRow[]; failed?: boolean }>({});
  useEffect(() => {
    let live = true;
    import(`@/generated/wards/${place.parent}.json`)
      .then(
        (m: { default: Record<string, WardRow[]> }) =>
          live && setState({ rows: m.default[place.id] }),
      )
      .catch(() => live && setState({ failed: true }));
    return () => {
      live = false;
    };
  }, [place]);
  return state;
}

export function Wards({
  place,
  index,
  title,
  table,
}: {
  place: Place;
  index: number;
  title: string;
  table: boolean;
}) {
  const { rows, failed } = useWards(place);
  const [ranked, setRanked] = useState(false);
  if (failed)
    return (
      <p role="status">
        The ward figures could not load.{" "}
        <a href="#wards">See them in the full profile</a>
      </p>
    );
  if (!rows) return <p role="status">Loading the wards…</p>;

  const { noun } = wardMeasures[index]!;
  const rate = percent(index);
  const own = place.values[index];
  const wards = wardFigures(rows, index);
  const order = [...wards].sort((a, b) => b.value - a.value || a.ward - b.ward);
  const [high, low] = [order[0], order.at(-1)!];
  const shown = ranked ? order : wards;
  const text = (v: number) => display(v, index);
  const small = wards.filter((w) => rate && w.base < 500).length;

  if (table)
    return (
      <DataTable
        head={
          rate
            ? ["Ward", title, "Against " + place.name, "Out of, " + noun]
            : ["Ward", title, "Share"]
        }
        rows={shown.map((w) =>
          rate
            ? [
                "Ward " + w.ward,
                text(w.value),
                signed(w.value - own) + " pp",
                number.format(w.base),
              ]
            : ["Ward " + w.ward, text(w.value), share(w.value, own)],
        )}
      />
    );

  const axis = niceAxis(low.value, Math.max(high.value, low.value + 1), 5);
  const hi = Math.min(100, axis.hi);
  const lo = Math.max(0, axis.lo);
  const at = (v: number) => (100 * (v - lo)) / (hi - lo) + "%";
  return (
    <>
      <p className="dn-read">
        From <strong>{text(low.value)}</strong> in Ward {low.ward} to{" "}
        <strong>{text(high.value)}</strong> in Ward {high.ward}.
      </p>
      <div className="dn-tools dn-order" role="group" aria-label="Order of wards">
        <button type="button" aria-pressed={!ranked} onClick={() => setRanked(false)}>
          Ward number
        </button>
        <button type="button" aria-pressed={ranked} onClick={() => setRanked(true)}>
          Highest first
        </button>
      </div>
      <div className={wards.length > 12 ? "dn-columns" : undefined}>
        {rate ? (
          <>
            <ul className="dn-ranges">
              {shown.map((w) => (
                <li key={w.ward}>
                  <span>Ward {w.ward}</span>
                  <span>
                    <strong>{text(w.value)}</strong>{" "}
                    <small>of {number.format(w.base)}</small>
                  </span>
                  <span data-track aria-hidden="true">
                    <em style={{ left: at(own) }} />
                    <b style={{ left: at(w.value) }} />
                  </span>
                </li>
              ))}
            </ul>
            <p className="dn-axis" aria-hidden="true">
              <span>{lo}%</span>
              <span>{hi}%</span>
            </p>
            <p className="dn-note">
              Dashed line: {place.name}, {text(own)}. The small figure is the number of{" "}
              {noun}.
              {small > 0 &&
                " In wards with only a few hundred, a handful of answers can move the rate."}
            </p>
          </>
        ) : (
          <PartList
            look="bars"
            whole={own}
            rows={shown.map((w) => ({ name: "Ward " + w.ward, value: w.value }))}
          />
        )}
      </div>
    </>
  );
}
