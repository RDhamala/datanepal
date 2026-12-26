import { useEffect, useState } from "react";
import {
  groupLoaders,
  groupRows,
  groupSexes,
  groupShare,
  shareLabel,
  type GroupData,
  type GroupRow,
  type GroupSex,
} from "@/lib/group-data";
import { peopleIn, type GroupTopic } from "@/lib/group-topics";
import { number, type Place } from "@/lib/place-stories";
import { compact } from "@/lib/search-normalize.mjs";

const SHOWN = 6;

type Props = { topic: GroupTopic; place: Place; nepal: Place; table: boolean };

export function RankedGroups({ topic, place, nepal, table }: Props) {
  const [data, setData] = useState<GroupData>();
  const [failed, setFailed] = useState(false);
  const [sex, setSex] = useState<GroupSex>("All");
  const [query, setQuery] = useState("");
  useEffect(() => {
    groupLoaders[topic.id]()
      .then(setData)
      .catch(() => setFailed(true));
  }, [topic]);
  const countOf = (p: Place) => peopleIn(topic, p);
  const label = (s: GroupSex) =>
    topic.total === "children" ? { All: "All", Women: "Girls", Men: "Boys" }[s] : s;
  if (!data && !failed) return <p>Loading {topic.plural}…</p>;
  const rows = data && groupRows(data, place.id, countOf(place), sex, topic.residual);
  if (!rows) {
    return (
      <p>
        {topic.title} unavailable. <a href="#profile">See the census profile</a>
      </p>
    );
  }
  const total = rows.reduce((sum, r) => sum + r.people, 0);
  const named = rows.filter((r) => r.people > 0 && r.name !== topic.residual);
  const drawn = [
    ...named.slice(0, SHOWN),
    ...rows.filter((r) => r.name === topic.residual),
  ];
  // Nepal's share of the same sex, for comparison. A residual holds different
  // groups in different places, so it is not compared.
  const country =
    place.id === nepal.id
      ? null
      : groupRows(data, nepal.id, countOf(nepal), sex, topic.residual);
  const countryTotal = country?.reduce((sum, r) => sum + r.people, 0);
  const inNepal = new Map(
    country
      ?.filter((r) => r.name !== topic.residual)
      .map((r) => [r.name, (100 * r.people) / countryTotal!]),
  );
  const shareOf = (r: GroupRow) => (total ? (100 * r.people) / total : 0);
  // The longest bar fills the row, unless Nepal's line needs more room.
  const full =
    Math.max(...drawn.flatMap((r) => [shareOf(r), inNepal.get(r.name) ?? 0])) || 1;
  const base =
    sex === "All"
      ? (topic.base ?? "all residents")
      : label(sex).toLowerCase() + (topic.who ?? "");
  const term = compact(query);
  const matches = rows.filter((r) => compact(r.name).includes(term));
  return (
    <div className="dn-groups">
      {data.split && (
        <div className="dn-tools">
          {groupSexes.map((s) => (
            <button key={s} aria-pressed={sex === s} onClick={() => setSex(s)}>
              {label(s)}
            </button>
          ))}
        </div>
      )}
      {table ? (
        // The reader announces its own changes; typing here should not repeat them.
        <div aria-live="off">
          {topic.total !== "children" && (
            <>
              <input
                type="search"
                aria-label={"Search " + topic.plural}
                placeholder={"Search " + topic.plural}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <small role="status">
                {term
                  ? matches.length + " of " + rows.length + " " + topic.plural
                  : rows.length + " " + topic.plural}
              </small>
            </>
          )}
          <table aria-label={topic.title + " in " + place.name}>
            <thead>
              <tr>
                <th scope="col">{topic.group}</th>
                <th scope="col">{sex === "All" ? "People" : label(sex)}</th>
                <th scope="col">Share</th>
                {country && <th scope="col">Nepal</th>}
              </tr>
            </thead>
            <tbody>
              {matches.map((r) => (
                <tr key={r.name}>
                  <th scope="row">{r.name}</th>
                  <td>{number.format(r.people)}</td>
                  <td>{groupShare(r.people, total)}</td>
                  {country && (
                    <td>
                      {inNepal.has(r.name) ? shareLabel(inNepal.get(r.name)!) : "–"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>{number.format(total)}</td>
                <td>100%</td>
                {country && <td>100%</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <ul aria-label={topic.title + " in " + place.name + ", largest first"}>
          {drawn.map((r) => (
            <li key={r.name}>
              <span>{r.name}</span>
              <strong>{number.format(r.people)}</strong>
              <small>{groupShare(r.people, total)}</small>
              <div>
                <i style={{ width: (100 * shareOf(r)) / full + "%" }} />
                {inNepal.has(r.name) && (
                  <em style={{ left: (100 * inNepal.get(r.name)!) / full + "%" }}>
                    <span className="sr-only">
                      Nepal {shareLabel(inNepal.get(r.name)!)}
                    </span>
                  </em>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="dn-caption">
        Share of {base}. {!table && country && "Dashed line: Nepal’s share. "}
        {!table &&
          rows.length > drawn.length &&
          `${named.length > SHOWN ? `The ${SHOWN} largest` : "Groups with nobody recorded are left out"}; the table lists all ${rows.length}.`}{" "}
        {topic.caution}
      </p>
    </div>
  );
}
