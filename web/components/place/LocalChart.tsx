"use client";

import { useEffect, useRef, useState } from "react";
import { shareText } from "@/lib/breakdowns";
import { formatNumber } from "@/lib/format";
import {
  topics,
  difference,
  peersForPlace,
  peerLabel,
  profileName,
  rate,
  type Measure,
  type ProfileRow,
} from "@/lib/profile-measures";

const measures: Record<Measure, [string, string, string, string]> = {
  literacy: [
    "Literacy rate",
    "Everyone 5+",
    "people aged 5 and over could read and write",
    "literacy-rate",
  ],
  female: [
    "Female literacy",
    "Females 5+",
    "women and girls aged 5 and over could read and write",
    "literacy-rate",
  ],
  male: [
    "Male literacy",
    "Males 5+",
    "men and boys aged 5 and over could read and write",
    "literacy-rate",
  ],
  water: [
    "Piped water",
    "Piped water",
    "private households used piped water on their premises as their main source of drinking water",
    "households-by-drinking-water",
  ],
  internet: [
    "Home internet",
    "Internet",
    "private households reported internet access at home",
    "households-by-facility",
  ],
  lighting: [
    "Electric lighting",
    "Lighting",
    "private households used electricity as their main source of light",
    "households-by-lighting",
  ],
  work: [
    "Employment",
    "Employment",
    "people aged 10 and over were usually economically active and employed",
    "population-by-economic-activity",
  ],
  abroad: [
    "Paid work abroad",
    "Paid work",
    "members reported abroad by households went for a salary or wage",
    "absent-population-by-reason",
  ],
};
const icons = [
  "M2 5Q7 3 12 6Q17 3 22 5V20Q17 18 12 21Q7 18 2 20Z M12 6V21",
  "M3 11 12 3 21 11V21H3Z M9 21V14H15V21",
  "M3 7H21V21H3Z M8 7V3H16V7 M3 12H21 M12 11V14",
  "M22 2 15 22 10 14 2 9Z M10 14 22 2",
  "M2 9 12 3 22 9H2 M5 12V18 M12 12V18 M19 12V18 M2 21H22",
];

function PeerPicker({
  place,
  peer,
  onChange,
}: {
  place: ProfileRow;
  peer: ProfileRow | null;
  onChange: (p: ProfileRow | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const options = peersForPlace(rows, place, query);
  async function open() {
    setLimit(30);
    setQuery("");
    setFailed(false);
    dialog.current?.showModal();
    search.current?.focus();
    if (rows.length) return;
    try {
      const { default: index } = await import("@/generated/profile-measures.json");
      setRows(index);
    } catch {
      setFailed(true);
    }
  }
  function select(row: ProfileRow | null) {
    onChange(row);
    dialog.current?.close();
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div className="lp-peer">
      <button ref={trigger} type="button" aria-haspopup="dialog" onClick={open}>
        {peer ? "Change comparison" : "Compare places"}
      </button>
      {peer && (
        <button type="button" onClick={() => select(null)}>
          Reset
        </button>
      )}
      <dialog ref={dialog} aria-labelledby="peer-title">
        <div className="lp-search">
          <div>
            <h3 id="peer-title">Compare with {profileName(place)}</h3>
            <button
              type="button"
              aria-label="Close comparison"
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </div>
          <input
            ref={search}
            type="search"
            value={query}
            aria-label="Find a place to compare"
            placeholder={
              place.level === 2 ? "Search districts" : "Search local governments"
            }
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(30);
            }}
          />
          <p role="status">
            {failed
              ? "Could not load comparisons. Close and try again."
              : !rows.length
                ? "Loading places…"
                : options.length
                  ? options.length + " matches"
                  : "No matches. Try another name."}
          </p>
        </div>
        {options.slice(0, limit).map((r) => (
          <button
            className="lp-option"
            type="button"
            key={r.id}
            onClick={() => select(r)}
          >
            {peerLabel(r)}
            {r.ne && (
              <span className="ne" lang="ne">
                {r.ne}
              </span>
            )}
          </button>
        ))}
        {options.length > limit && (
          <button
            className="lp-option"
            type="button"
            onClick={() => setLimit((n) => n + 30)}
          >
            Show more places
          </button>
        )}
      </dialog>
    </div>
  );
}

export function LocalChart({
  place,
  parent,
  nepal,
  children,
}: {
  place: ProfileRow;
  parent: ProfileRow;
  nepal: ProfileRow;
  children: React.ReactNode;
}) {
  const [topic, setTopic] = useState<(typeof topics)[number]>(topics[0]);
  const [metric, setMetric] = useState<Measure>("literacy");
  const [peer, setPeer] = useState<ProfileRow | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [title, , definition, slug] = measures[metric];
  const reference = peer ?? parent;
  const label = (row: ProfileRow) => (row === peer ? peerLabel(row) : profileName(row));
  const value = rate(place, metric);
  const rows = peer ? [place, peer] : [place, parent, nepal];
  const gap = difference(value, rate(reference, metric), label(reference));
  const choices: readonly Measure[] = topic.measures;
  return (
    <section className="lp-chart lp-panel" aria-label="Explore this place">
      <nav className="lp-tabs" aria-label="Profile topics">
        {topics.map((item, i) => (
          <button
            key={item.section}
            type="button"
            aria-pressed={topic === item}
            disabled={!ready}
            onClick={() => {
              if (item === topic) return;
              setTopic(item);
              setMetric(item.measures[0] ?? "literacy");
            }}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <path d={icons[i]} />
            </svg>
            {item.name}
          </button>
        ))}
      </nav>
      {!ready && <noscript>Open the full profile below for every topic.</noscript>}
      <div className="lp-live" role="status">
        {choices.length
          ? title + ". " + shareText(value) + ". " + gap
          : "Federal grants"}
      </div>
      {!choices.length ? (
        children
      ) : (
        <>
          <div className="lp-body">
            <div className="lp-line">
              <h2>{title}</h2>
              {choices.length > 1 && (
                <select
                  aria-label={"Measure for " + topic.name}
                  value={metric}
                  disabled={!ready}
                  onChange={(e) => setMetric(e.target.value as Measure)}
                >
                  {choices.map((k) => (
                    <option key={k} value={k}>
                      {measures[k][1]}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className="lp-lead">
              <strong>{shareText(value)}</strong> of {definition}.
            </p>
            <figure
              aria-label={title + ", 2021 census"}
              data-long={rows.some(
                (r) => /\S{11}/.test(label(r)) || label(r).length > 23,
              )}
            >
              <div className="lp-axis" aria-hidden="true">
                <span>0%</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span>100%</span>
              </div>
              {rows.map((row) => (
                <div key={row.id} className="lp-bar" data-current={row.id === place.id}>
                  <span>{label(row)}</span>
                  <span className="lp-track" aria-hidden="true">
                    <span style={{ width: rate(row, metric) + "%" }} />
                  </span>
                  <strong>{shareText(rate(row, metric))}</strong>
                </div>
              ))}
            </figure>
            <p className="lp-note">{gap}</p>
            <div className="lp-line lp-tools">
              {ready && <PeerPicker place={place} peer={peer} onChange={setPeer} />}
              <span>NSO · 2021 census</span>
            </div>
          </div>
          <details className="lp-counts">
            <summary>Counts, definitions and source</summary>
            <table>
              <caption>{title} · 2021 census</caption>
              <thead>
                <tr>
                  <th scope="col">Place</th>
                  <th scope="col">Count</th>
                  <th scope="col">Group total</th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{label(row)}</th>
                    <td>{formatNumber(row.values[metric][0])}</td>
                    <td>{formatNumber(row.values[metric][1])}</td>
                    <td>{rate(row, metric).toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Each share divides the count by the group total. Differences use unrounded
              shares.
            </p>
            {metric === "abroad" && (
              <p>
                The group covers members living abroad reported by households in Nepal.
                It can miss families where everyone moved abroad.
              </p>
            )}
            {metric === "work" && (
              <p>
                The denominator includes everyone aged 10 or over, including people
                outside the labour force.
              </p>
            )}
            <p>
              <a href="https://censusresults.nsonepal.gov.np/">
                National Statistics Office
              </a>{" "}
              · <a href={"/indicators/" + slug + "/"}>Full indicator</a> ·{" "}
              <a href={"#" + topic.section}>More on {topic.name}</a>
            </p>
          </details>
        </>
      )}
    </section>
  );
}
