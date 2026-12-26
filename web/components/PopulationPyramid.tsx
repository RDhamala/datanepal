"use client";

import { useState } from "react";
import { number } from "@/lib/place-stories";

type Bands = number[][];

function age(i: number) {
  return i === 16 ? "80+" : 5 * i + "–" + (5 * i + 4);
}

function sum(rows: Bands, side: number) {
  return rows.reduce((total, pair) => total + pair[side], 0);
}

export function PopulationPyramid({
  place,
  table = false,
  census,
  projection,
  nepal,
}: {
  place: { name: string };
  table?: boolean;
  census: Bands;
  projection?: Bands;
  /** National counts on the same basis, drawn as an outline at this place's size. */
  nepal?: Bands;
}) {
  const [selected, setSelected] = useState<number>();
  const [year, setYear] = useState(2021);
  const projected = year === 2023 && projection;
  const rows = projected || census;
  const total = sum(rows, 0) + sum(rows, 1);
  const share = (n: number) => ((100 * n) / total).toFixed(1) + "%";
  // Nepal's shape at this place's size. A projection is not set against a count.
  const ratio = nepal && total / (sum(nepal, 0) + sum(nepal, 1));
  const marks =
    ratio && !projected ? nepal.map((pair) => pair.map((n) => n * ratio)) : undefined;
  // One scale for both years, so switching shows change and not rescaling.
  const all = sum(census, 0) + sum(census, 1);
  const max = Math.max(
    ...census.flat(),
    ...(projection ?? []).flat(),
    ...(nepal ?? []).flat().map((n) => (n * all) / (sum(nepal!, 0) + sum(nepal!, 1))),
  );
  const labels = ["Male", "Female"];
  const groups = [
    ["Children", "0–14", rows.slice(0, 3)],
    ["Working age", "15–64", rows.slice(3, 13)],
    ["Older adults", "65+", rows.slice(13)],
  ] as const;
  return (
    <div className="dn-pyramid">
      {projection && (
        <div className="dn-tools" role="group" aria-label="Year">
          {[2021, 2023].map((y) => (
            <button
              type="button"
              key={y}
              aria-pressed={year === y}
              onClick={() => setYear(y)}
            >
              {y === 2021 ? "2021 Census" : "2023 projection"}
            </button>
          ))}
        </div>
      )}
      {projected && (
        <p>
          Modelled by UNFPA for {place.name}. These are not census counts, and the total
          is {number.format(total)}.
        </p>
      )}
      <dl>
        {groups.map(([label, years, subset]) => {
          const n = sum(subset, 0) + sum(subset, 1);
          return (
            <div key={label}>
              <dt>
                {label}
                <small>{years}</small>
              </dt>
              <dd>
                <strong>{share(n)}</strong>
                <small>{number.format(n)}</small>
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="dn-sex">
        {labels.map((label, i) => (
          <div key={label}>
            <b>{label}</b>
            <div>
              {number.format(sum(rows, i))} · {share(sum(rows, i))}
            </div>
          </div>
        ))}
      </div>
      {table ? (
        <table aria-label="Population by age and sex">
          <thead>
            <tr>
              <th>Age</th>
              <th>Male</th>
              <th>Female</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([m, f], i) => (
              <tr key={i}>
                <th scope="row">{age(i)}</th>
                <td>{number.format(m)}</td>
                <td>{number.format(f)}</td>
                <td>{number.format(m + f)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <figure aria-label="Population pyramid">
          <figcaption>
            Select an age group for exact counts.
            {marks && " Dark marks show Nepal’s age pattern."}
          </figcaption>
          {rows.map((_, position) => {
            const i = rows.length - 1 - position;
            const pair = rows[i];
            const [male, female] = pair.map((n) => number.format(n));
            const detail = male + " male, " + female + " female";
            return (
              <button
                key={i}
                type="button"
                aria-pressed={selected === i}
                aria-label={"Age " + age(i) + ", " + detail}
                onClick={() => setSelected(selected === i ? undefined : i)}
              >
                <i style={{ width: (100 * pair[0]) / max + "%" }} />
                <span>{age(i)}</span>
                <i style={{ width: (100 * pair[1]) / max + "%" }} />
                {marks?.[i].map((n, side) => (
                  <s key={side} style={{ "--at": n / max } as React.CSSProperties} />
                ))}
                {selected === i && (
                  <>
                    <b>{male}</b>
                    <b>{female}</b>
                  </>
                )}
              </button>
            );
          })}
        </figure>
      )}
    </div>
  );
}
