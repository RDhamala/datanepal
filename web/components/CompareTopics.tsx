"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "@/components/kit/Link";
import { useCitation } from "@/components/useCitation";
import {
  compareGroups,
  disasterView,
  healthRate,
  largestGroup,
  placeColors,
  povertyVerdict,
  type Loaded,
  type Topic,
} from "@/lib/compare-topics";
import { difference } from "@/lib/comparisons";
import { groupLoaders, groupShare, type GroupData } from "@/lib/group-data";
import { groupTopics } from "@/lib/group-topics";
import {
  number,
  povertyOf,
  povertyStory,
  rangeText,
  type Place,
} from "@/lib/place-stories";
import { againstAverage } from "@/lib/rainfall";

type Selection = { path: string; name: string };
type Props = {
  topic: Topic;
  places: Place[];
  selected: Selection[];
  loaded: Loaded | null;
  failed: boolean;
  view: string;
  onView: (view: string) => void;
};
type Drawing = {
  period: string;
  source: string[];
  note: string;
  chart: ReactNode;
  head: string[];
  rows: ReactNode[][];
};

const mm = (n: number) => number.format(Math.round(n)) + " mm";
const one = (n: number) => n.toFixed(1);
/** The gap from the reference. A percentage of nothing is left unsaid. */
const gap = (value: number, reference: number) =>
  difference(value, reference, false, false).split(" · ")[0];
const plural = (n: number, a: string, b: string) =>
  number.format(n) + " " + (n === 1 ? a : b);

function Bars({
  rows,
}: {
  rows: {
    name: string;
    value: number | null;
    text: string;
    detail?: string;
    against?: string;
  }[];
}) {
  const max = Math.max(...rows.map((r) => r.value ?? 0)) || 1;
  return (
    <div className="cmp-values">
      {rows.map((r, i) => (
        <div key={i} className="cmp-row">
          <span>
            <i style={{ background: placeColors[i] }} />
            {r.name}
          </span>
          <strong>{r.text}</strong>
          {r.value !== null && (
            <div className="cmp-track" aria-hidden="true">
              <div
                style={{
                  width: (100 * r.value) / max + "%",
                  background: placeColors[i],
                }}
              />
            </div>
          )}
          {r.detail && <small className="cmp-full">{r.detail}</small>}
          {r.against && <small className="cmp-full">{r.against}</small>}
        </div>
      ))}
    </div>
  );
}

function poverty({ places, selected }: Props): Drawing {
  const rates = places.map(povertyOf);
  const max = Math.min(100, Math.ceil(Math.max(...rates.map((r) => r.high)) / 10) * 10);
  const at = (v: number) => (100 * v) / max + "%";
  const story = povertyStory(places[0]);
  const method = (p: Place) => (p.level < 2 ? "Survey" : "Modelled");
  // The verdict names the reference as the page does, namesakes told apart.
  const named = places.map((p, i) => ({ ...p, name: selected[i].name }));
  return {
    period: "2022/23 · Estimates",
    source: [story.source, story.url],
    note:
      story.note +
      " Dot: estimate. Bar: likely range. Where two ranges overlap, the difference may not be real.",
    chart: (
      <div className="cmp-values">
        {places.map((p, i) => (
          <div key={p.id} className="cmp-row">
            <span>
              <i style={{ background: placeColors[i] }} />
              {selected[i].name}
            </span>
            <strong>{one(rates[i].value)}%</strong>
            <div
              className="cmp-span"
              aria-hidden="true"
              style={{ color: placeColors[i] }}
            >
              <i
                style={{
                  left: at(rates[i].low),
                  width: at(rates[i].high - rates[i].low),
                }}
              />
              <b style={{ left: at(rates[i].value) }} />
            </div>
            <small className="cmp-full">Likely range {rangeText(rates[i])}</small>
            <small className="cmp-full">
              {i ? povertyVerdict(named[i], named[0]) : "Reference"}
            </small>
          </div>
        ))}
        <p className="cmp-axis" aria-hidden="true">
          <span>0%</span>
          <span>{max}%</span>
        </p>
      </div>
    ),
    head: ["Place", "Estimate", "Likely range", "Method"],
    rows: places.map((p, i) => [
      selected[i].name,
      one(rates[i].value) + "%",
      rangeText(rates[i]),
      method(p),
    ]),
  };
}

function health({ places, selected, loaded }: Props): Drawing {
  const { figures, meta } = loaded!;
  const rows = places.map((p) => ({
    rate: healthRate(p, figures[p.id]),
    n: figures[p.id].health,
  }));
  return {
    period: meta.health + " · For every 10,000 people",
    source: meta.sources["mohp-nhfr"],
    note: "Facilities on the government’s registry, for every 10,000 people of the 2021 census. Private clinics are listed only once they register, so they are left out of the rate. City residents also use hospitals.",
    chart: (
      <Bars
        rows={rows.map((r, i) => ({
          name: selected[i].name,
          value: r.rate,
          text: one(r.rate),
          detail: plural(r.n[0], "facility", "facilities"),
          against: i ? gap(r.rate, rows[0].rate) : "Reference",
        }))}
      />
    ),
    head: [
      "Place",
      "For every 10,000 people",
      "Public health posts and centres",
      "Public hospitals",
      "All public",
      "Private and other",
    ],
    rows: rows.map((r, i) => [
      selected[i].name,
      one(r.rate),
      ...[r.n[0], r.n[1], r.n[2], r.n[3] - r.n[2]].map((n) => number.format(n)),
    ]),
  };
}

function disasters({ places, selected, loaded }: Props): Drawing {
  const { local, period, rows } = disasterView(places, loaded!);
  const base = rows[0];
  return {
    period: period + (local ? " · Recorded deaths" : " · A year, per 100,000 people"),
    source: loaded!.meta.sources["bipad-incidents"],
    note:
      "Fires, floods, landslides, heavy rain, lightning, wind storms and earthquakes on the national register, which depends on someone reporting each one. " +
      (local
        ? "Local governments have one total, for 2018 to 2022, so every place here is shown for those years. These are counts, so places with more people tend to have more."
        : "Where few people live, one disaster can set the rate."),
    chart: (
      <Bars
        rows={rows.map((r, i) => {
          const value = local ? (r.counts?.[1] ?? null) : r.rate;
          const from = local ? (base.counts?.[1] ?? null) : base.rate;
          return {
            name: selected[i].name,
            value,
            text: !r.counts
              ? "No record"
              : local
                ? number.format(r.counts[1])
                : one(r.rate!),
            detail: !r.counts
              ? "Not the same as no disaster"
              : local
                ? "in " + plural(r.counts[0], "recorded disaster", "recorded disasters")
                : plural(r.counts[1], "death", "deaths") + " in all",
            against:
              i === 0
                ? "Reference"
                : value === null || from === null
                  ? undefined
                  : gap(value, from),
          };
        })}
      />
    ),
    head: [
      "Place",
      ...(local ? [] : ["Deaths a year per 100,000"]),
      "Deaths",
      "Injuries",
      "Houses destroyed",
      "Disasters recorded",
    ],
    rows: rows.map((r, i) => [
      selected[i].name,
      ...(local ? [] : [one(r.rate!)]),
      ...[1, 2, 3, 0].map((k) => (r.counts ? number.format(r.counts[k]) : "No record")),
    ]),
  };
}

function rain({ places, selected, loaded }: Props): Drawing {
  const { figures, meta } = loaded!;
  const rows = places.map((p) => figures[p.id].rain!);
  const latest = (r: number[]) => againstAverage(r[2], r[1]);
  return {
    period: "1989 to 2018 average · Satellite estimates",
    source: meta.sources["wfp-rainfall-npl"],
    note: "Averages across each whole area. A single town can be far wetter or drier. The monsoon is June to September.",
    chart: (
      <Bars
        rows={rows.map((r, i) => ({
          name: selected[i].name,
          value: r[0],
          text: mm(r[0]),
          detail: meta.monsoon + " monsoon: " + latest(r),
          against: i ? gap(Math.round(r[0]), Math.round(rows[0][0])) : "Reference",
        }))}
      />
    ),
    head: [
      "Place",
      "Average year",
      "Average monsoon",
      meta.monsoon + " monsoon",
      "Against average",
    ],
    rows: rows.map((r, i) => [selected[i].name, ...r.map(mm), latest(r)]),
  };
}

function groups(
  { topic, places, selected }: Props,
  data: GroupData | null,
): Drawing | null {
  const spec = groupTopics.find((g) => g.id === topic.id)!;
  const compared = data && compareGroups(data, places, topic.id);
  if (!compared) return null;
  const { lines, totals, shown } = compared;
  const share = (people: number | null, i: number) =>
    people === null
      ? spec.residual === "Others"
        ? "<10 people"
        : "—"
      : groupShare(people, totals[i]);
  const max = Math.max(
    ...shown.flatMap((l) => l.people.map((n, i) => (n ?? 0) / totals[i])),
  );
  return {
    period: "2021 Census · Share of " + (spec.base ?? "residents"),
    source: ["National Statistics Office", "https://censusresults.nsonepal.gov.np/"],
    note:
      spec.note +
      (lines.length > shown.length ? " The table lists every group." : "") +
      (spec.residual === "Others"
        ? " Others is not the same people in each place, so it is not drawn."
        : ""),
    chart: (
      <ul className="cmp-groups">
        {shown.map((line) => (
          <li key={line.name}>
            <h3>{line.name}</h3>
            <ul>
              {line.people.map((n, i) => (
                <li key={i}>
                  <span>
                    <i style={{ background: placeColors[i] }} />
                    {selected[i].name}
                  </span>
                  <div aria-hidden="true">
                    <b
                      style={{
                        width: (100 * (n ?? 0)) / totals[i] / max + "%",
                        background: placeColors[i],
                      }}
                    />
                  </div>
                  <strong>{share(n, i)}</strong>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    ),
    head: [spec.group, ...selected.map((p) => p.name)],
    rows: lines.map((line) => [
      line.name,
      ...line.people.map((n, i) => (
        <span key={i}>
          {share(n, i)}
          {n !== null && <small>{number.format(n)}</small>}
        </span>
      )),
    ]),
  };
}

/** A group table is up to 130 KB, so it waits until its chart is near. */
function useGroups(topic: Topic) {
  const ref = useRef<HTMLElement>(null);
  const [data, setData] = useState<GroupData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const load = groupLoaders[topic.id];
    if (!load || !ref.current) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        load()
          .then(setData)
          .catch(() => setFailed(true));
      },
      { rootMargin: "300px" },
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [topic.id]);
  return { ref, data, failed };
}

const draw = { range: poverty, health, disasters, rain };

export function TopicChart(props: Props) {
  const { topic, places, selected, loaded, view, onView } = props;
  const group = useGroups(topic);
  const { notice, cite } = useCitation();
  const failed = topic.kind === "groups" ? group.failed : props.failed;
  const drawing =
    topic.kind === "groups"
      ? groups(props, group.data)
      : topic.kind === "range" || (loaded && places.every((p) => loaded.figures[p.id]))
        ? draw[topic.kind](props)
        : null;
  const table = view === "Table";
  return (
    <article className="cmp-chart" id={"cmp-" + topic.id} ref={group.ref}>
      <header>
        <h2>{topic.title}</h2>
        <div className="cmp-chart-head">
          <span>{drawing?.period}</span>
          <button onClick={() => onView(table ? "Latest" : "Table")}>
            {table ? "Show as chart" : "Show as table"}
          </button>
        </div>
      </header>
      {!drawing ? (
        <p className="cmp-wait" role="status">
          {failed || (topic.kind === "groups" && group.data)
            ? "Could not load these figures. Reload to try again."
            : "Loading figures…"}
        </p>
      ) : (
        <>
          {table ? (
            <div
              className="cmp-scroll"
              tabIndex={0}
              role="region"
              aria-label={topic.title + ", values"}
            >
              <table>
                <thead>
                  <tr>
                    {drawing.head.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {drawing.rows.map(([name, ...cells], i) => (
                    <tr key={i}>
                      <th>{name}</th>
                      {cells.map((c, k) => (
                        <td key={k}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            drawing.chart
          )}
          <p className="cmp-note">{drawing.note}</p>
          <footer>
            <a href={drawing.source[1]}>{drawing.source[0]} ↗</a>
            <button
              onClick={() =>
                cite(
                  [
                    topic.title,
                    selected.map((p) => p.name).join(", "),
                    drawing.period.replaceAll(" · ", ", "),
                    ...drawing.source,
                  ],
                  topic.id,
                  table ? "Table" : "Latest",
                )
              }
            >
              Copy citation
            </button>
            <Link href={"/indicators/" + topic.id.replaceAll("_", "-") + "/"}>
              Indicator →
            </Link>
          </footer>
          <p role="status">{notice}</p>
        </>
      )}
    </article>
  );
}

/** One line a place for the table of everything the places share. */
export function topicCells(topic: Topic, places: Place[], loaded: Loaded | null) {
  if (topic.kind === "range")
    return {
      when: "2022/23 · Estimates, with likely range",
      cells: places.map((p) => {
        const r = povertyOf(p);
        return one(r.value) + "% (" + rangeText(r) + ")";
      }),
    };
  if (!loaded || places.some((p) => !loaded.figures[p.id])) return null;
  const { meta, figures } = loaded;
  if (topic.kind === "groups")
    return {
      when: "2021 · Largest group",
      cells: places.map((p) => {
        const lead = largestGroup(loaded, p, topic.id);
        return lead ? lead.name + ", " + lead.share : "—";
      }),
    };
  if (topic.kind === "health")
    return {
      when: meta.health + " · For every 10,000 people",
      cells: places.map((p) => one(healthRate(p, figures[p.id]))),
    };
  if (topic.kind === "rain")
    return {
      when: "1989 to 2018 average · Satellite estimates",
      cells: places.map((p) => mm(figures[p.id].rain![0])),
    };
  const { period, rows } = disasterView(places, loaded);
  return {
    when: period + " · Recorded deaths",
    cells: rows.map((r) => (r.counts ? number.format(r.counts[1]) : "No record")),
  };
}
