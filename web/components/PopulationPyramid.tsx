import { useEffect, useState } from "react";
import { number, type Place } from "@/lib/place-stories";

type Bands = number[][];

function age(i: number) {
  return i === 16 ? "80+" : 5 * i + "–" + (5 * i + 4);
}

function sum(rows: Bands, side: number) {
  return rows.reduce((total, pair) => total + pair[side], 0);
}

export function PopulationPyramid({ place, table }: { place: Place; table: boolean }) {
  const [data, setData] = useState<Record<string, Bands>>();
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<number>();
  useEffect(() => {
    import("@/generated/pyramids.json")
      .then((m) => setData(m.default))
      .catch(() => setFailed(true));
  }, []);
  const rows = data?.[place.id];
  if (!data && !failed) return <p>Loading age groups…</p>;
  if (!rows || sum(rows, 0) + sum(rows, 1) !== place.values[5]) {
    return (
      <p>
        Age groups unavailable. <a href="#profile">See the census profile</a>
      </p>
    );
  }
  const total = place.values[5];
  const share = (n: number) => ((100 * n) / total).toFixed(1) + "%";
  const max = Math.max(...rows.flat());
  const labels = ["Male", "Female"];
  const groups = [
    ["Children", "0–14", rows.slice(0, 3)],
    ["Working age", "15–64", rows.slice(3, 13)],
    ["Older adults", "65+", rows.slice(13)],
  ] as const;
  return (
    <div className="dn-pyramid">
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
          <figcaption>Select an age group for exact counts.</figcaption>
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
