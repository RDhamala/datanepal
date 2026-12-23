import { lazy, Suspense, type ReactNode } from "react";
import {
  censusStory,
  display,
  fiscalStories,
  number,
  percent,
  type Place,
  type Story,
} from "@/lib/place-stories";
import groups from "@/lib/breakdown-groups.json";
import { PopulationPyramid } from "../PopulationPyramid";
import * as P from "./parts";
import * as T from "./time";

// These drawings sit behind tabs or a data file, so they load with the first
// one chosen and stay out of every page's opening download.
const drawings = () => import("./later");
const ProvinceCircles = lazy(() =>
  drawings().then((m) => ({ default: m.ProvinceCircles })),
);
const ProvinceScatter = lazy(() =>
  drawings().then((m) => ({ default: m.ProvinceScatter })),
);
const DistrictMap = lazy(() => drawings().then((m) => ({ default: m.DistrictMap })));
const SexRows = lazy(() => drawings().then((m) => ({ default: m.SexRows })));
const Lines = lazy(() => drawings().then((m) => ({ default: m.Lines })));
const YearStacks = lazy(() => drawings().then((m) => ({ default: m.YearStacks })));
const GrantPairs = lazy(() => drawings().then((m) => ({ default: m.GrantPairs })));
const SeatSquares = lazy(() => drawings().then((m) => ({ default: m.SeatSquares })));
const Endpoints = lazy(() => drawings().then((m) => ({ default: m.Endpoints })));
const later = (chart: ReactNode) => (
  <Suspense fallback={<p role="status">Loading the chart…</p>}>{chart}</Suspense>
);

export type Bands = number[][];
/** The parts behind one place, from generated/breakdowns. */
export type Breakdown = {
  water: number[];
  toilet: number[];
  disability: number[][];
  education: number[][];
  reasons: number[][];
  destinations: number[][];
  grants: { year: number; types: number[]; actual: number | null }[];
  ages: Bands;
  /** Nepal counted on the same basis, for the outline behind another place. */
  nepal?: Bands;
  projection?: Bands;
  seats?: string[][];
  prices?: { all: number[]; food: number[]; services: number[] };
};

export type View = {
  label: string;
  head?: string[];
  rows?: ReactNode[][];
  chart: ReactNode;
  note?: ReactNode;
  /** Stays below the chart and below the table that replaces it. */
  foot?: ReactNode;
};
export type Option = {
  id: string;
  name: string;
  /** Present when the parts have to be loaded before drawing. */
  parts?: (data: Breakdown) => View;
  view?: () => View;
};
export type Context = {
  story: Story;
  place: Place;
  index: number;
  nepal: Place;
  parent?: Place;
  provinces: Place[];
  districts: Place[];
  siblings: Place[];
  pick: (p: Place) => void;
  colors: Record<string, string>;
  table: boolean;
};

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const npr = (n: number) => "NPR " + compact.format(n);
const levels = ["Nepal", "Provinces", "Districts", "Local governments"];
const archive = "https://www.nsonepal.gov.np/content/7695/7695-population-2011/";
const boundaries = (
  <>
    2011 figures use the later geographic boundaries. <a href={archive}>CBS 2011 ↗</a>
  </>
);
const localSum = (p: Place) =>
  "This adds up local governments. It leaves out " +
  (p.level === 0 ? "provincial budgets." : "the province’s own budget.");

export function populationChange(place: Place) {
  const start = place.prior[5];
  const change = place.values[5] - start;
  if (!change) return "Population was unchanged from 2011 to 2021.";
  const percent = (100 * Math.abs(change)) / start;
  const rate = percent < 0.1 ? percent.toPrecision(1) : percent.toFixed(1);
  const direction = change > 0 ? "grew" : "fell";
  const count = number.format(Math.abs(change));
  return `Population ${direction} by ${count} (${rate}%) from 2011 to 2021.`;
}

type GroupName = keyof typeof groups;
type Sex = "All" | "Women" | "Men";
/** Name one table's cells. Men are everyone less women, checked at build time. */
export function partsOf(
  name: GroupName,
  cells: number[] | number[][],
  sex: Sex = "All",
) {
  return groups[name].members.map(([, label], i): P.Part => {
    const cell = cells[i];
    if (typeof cell === "number") return { name: label, value: cell };
    const [all, women] = cell;
    return {
      name: label,
      value: sex === "All" ? all : sex === "Women" ? women : all - women,
    };
  });
}

export const pooled = P.pooled;

const shareRows = (rows: P.Part[], whole = P.total(rows)) =>
  rows.map((r) => [r.name, number.format(r.value), P.share(r.value, whole)]);

const placeLink = (c: Context, p: Place) => (
  <button
    type="button"
    aria-current={p.id === c.place.id ? "true" : undefined}
    onClick={() => c.pick(p)}
  >
    {p.name}
  </button>
);

/** Rank a place among the others under the same parent. */
function peers(
  c: Context,
  value: (p: Place) => { value: number; text: string } | undefined,
  rate: boolean,
  as?: { name: string; measure: string; note: string },
): Option[] {
  const { place, parent } = c;
  const rows = c.siblings
    .flatMap((p) => {
      const v = value(p);
      return v ? [{ place: p, ...v }] : [];
    })
    .sort((a, b) => b.value - a.value || a.place.name.localeCompare(b.place.name));
  const own = rows.find((r) => r.place.id === place.id);
  if (!parent || !own || rows.length < 2) return [];
  const group = levels[place.level] + " in " + parent.name;
  return [
    {
      id: as ? "peers-each" : "peers",
      name: as?.name ?? group,
      view: () => ({
        label: as
          ? as.measure +
            ", " +
            group.toLowerCase().replace(parent.name.toLowerCase(), parent.name)
          : group,
        head: ["Rank", "Place", as?.measure ?? c.story.title, "Against " + place.name],
        rows: rows.map((r) => [
          P.rankOf(rows, r.value),
          placeLink(c, r.place),
          r.text,
          P.against(r, own, rate),
        ]),
        chart: <P.PeerRanks rows={rows} own={own} rate={rate} pick={c.pick} />,
        note:
          `${place.name} ranks ${P.rankOf(rows, own.value)} of ${rows.length}. ` +
          "The dashed mark repeats its value on each row." +
          (rows.length > 7 ? " The table lists every place." : "") +
          " Select a row to open that place." +
          (as ? " " + as.note : ""),
      }),
    },
  ];
}

function provinceRates(c: Context, i: number): Option {
  const nepal = c.nepal.values[i];
  const rows = c.provinces
    .map((place) => ({
      place,
      value: place.values[i],
      text: display(place.values[i], i),
    }))
    .sort((a, b) => b.value - a.value);
  return {
    id: "provinces",
    name: "By province",
    view: () => ({
      label: "Dashed line: Nepal " + display(nepal, i),
      head: ["Province", c.story.title, "Against Nepal"],
      rows: rows.map((r) => [r.place.name, r.text, T.signed(r.value - nepal) + " pp"]),
      chart: <P.Deviations rows={rows} nepal={nepal} />,
      note: "Select a row to see its distance from the national rate.",
    }),
  };
}

/** Every district's rate, or only a province's own when one is chosen. */
function districtMap(c: Context, i: number): Option[] {
  const { place } = c;
  if (!percent(i) || place.level > 1) return [];
  const nepal = c.nepal.values[i];
  const rows = c.districts
    .filter((p) => !place.level || p.parent === place.id)
    .map((p) => ({ place: p, value: p.values[i], text: display(p.values[i], i) }))
    .sort((a, b) => b.value - a.value);
  return [
    {
      id: "map",
      name: "District map",
      view: () => ({
        label: c.story.title + " by district",
        head: ["Rank", "District", c.story.title, "Against Nepal"],
        rows: rows.map((r) => [
          P.rankOf(rows, r.value),
          placeLink(c, r.place),
          r.text,
          T.signed(r.value - nepal) + " pp",
        ]),
        chart: later(<DistrictMap rows={rows} nepal={nepal} pick={c.pick} />),
        note: "Darker districts have higher rates. Select one on the map or in the list.",
      }),
    },
  ];
}

/** An amount shared across the people living in households in 2021. */
function perPerson(
  c: Context,
  latest: (p: Place) => Story["points"][number] | undefined,
): Option[] {
  const { story, place } = c;
  const year = story.points.at(-1)?.year;
  const each = (p: Place) => {
    const point = latest(p);
    if (!point || point.year !== year) return;
    const value = point.value / p.residents;
    return { value, text: "NPR " + number.format(Math.round(value)) };
  };
  const nepal = each(c.nepal);
  if (!nepal) return [];
  const note =
    story.period +
    " amounts divided by people in households at the 2021 census. Places that have grown since read high.";
  if (place.level)
    return peers(c, each, false, {
      name: "Per person",
      measure: story.title + " per person",
      note: "Nepal: " + nepal.text + ". " + note,
    });
  const rows = c.provinces
    .flatMap((p) => {
      const v = each(p);
      return v ? [{ label: p.name, ...v }] : [];
    })
    .sort((a, b) => b.value - a.value);
  const all = [{ label: "Nepal", ...nepal }, ...rows];
  return [
    {
      id: "peers-each",
      name: "Per person",
      view: () => ({
        label: story.title + " per person",
        head: ["Place", "Per person"],
        rows: all.map((r) => [r.label, r.text]),
        chart: <P.PeriodBars rows={all} max={Math.max(...all.map((r) => r.value))} />,
        note,
      }),
    },
  ];
}

function provinceBars(
  c: Context,
  value: (p: Place) => { value: number; text: string } | undefined,
): Option {
  const rows = c.provinces
    .flatMap((p) => {
      const v = value(p);
      return v ? [{ name: p.name, ...v }] : [];
    })
    .sort((a, b) => b.value - a.value);
  const text = new Map(rows.map((r) => [r.value, r.text]));
  const whole = rows.reduce((n, r) => n + r.value, 0);
  return {
    id: "provinces",
    name: "By province",
    view: () => ({
      label: c.story.title + " by province",
      head: ["Province", c.story.title, "Share"],
      rows: rows.map((r) => [r.name, r.text, P.share(r.value, whole)]),
      chart: (
        <P.PartList
          look="bars"
          rows={rows}
          whole={whole}
          format={(n) => text.get(n) ?? number.format(n)}
        />
      ),
    }),
  };
}

/** The same rate at each level above a place, down to the place itself. */
function rateLevels(c: Context, i: number): Option[] {
  if (!c.parent) return [];
  const chain = [c.place, c.parent];
  if (c.parent.level > 0) {
    const above = c.provinces.find((p) => p.id === c.parent!.parent);
    if (above) chain.push(above);
    chain.push(c.nepal);
  }
  const gap = c.place.values[i] - c.nepal.values[i];
  return [
    {
      id: "now",
      name: "Overview",
      view: () => ({
        label: c.story.title,
        head: ["Place", c.story.title, "Against Nepal"],
        rows: chain.map((p) => [
          placeLink(c, p),
          display(p.values[i], i),
          p === c.nepal ? "—" : T.signed(p.values[i] - c.nepal.values[i]) + " pp",
        ]),
        chart: (
          <P.LevelDots
            pick={c.pick}
            rows={chain.map((place) => ({ place, value: place.values[i] }))}
          />
        ),
        note:
          c.place.name +
          (Math.abs(gap) < 0.05
            ? " matched the national rate."
            : ` was ${Math.abs(gap).toFixed(1)} percentage points ${gap > 0 ? "above" : "below"} the national rate.`),
      }),
    },
  ];
}

/** A count as a share of the area above it, or of a wider group. */
function within(
  id: string,
  label: string,
  value: number,
  whole: number,
  basis: string,
  foot?: ReactNode,
): Option {
  return {
    id,
    name: "Overview",
    view: () => ({
      label,
      head: ["Measure", "Count", "Share"],
      rows: [
        [label, number.format(value), P.share(value, whole)],
        [basis, number.format(whole), "100%"],
      ],
      chart: (
        <P.ShareBar value={value} whole={whole}>
          {basis}
        </P.ShareBar>
      ),
      foot,
    }),
  };
}

function history(c: Context): Option {
  const { story, place, index } = c;
  const [a, b] = story.points;
  const rate = percent(index);
  const national = censusStory(c.nepal, index).points;
  const paired = index === 0 && place.level > 0;
  const change = b.value - a.value;
  return {
    id: "history",
    name: "History",
    view: () => ({
      label: story.title + " at two censuses",
      head: ["Year", story.title, ...(paired ? ["Nepal"] : [])],
      rows: story.points.map((p, i) => [
        p.year,
        p.text,
        ...(paired ? [national[i].text] : []),
      ]),
      chart:
        index === 0 ? (
          <Slope
            place={place}
            points={story.points}
            nepal={paired ? national : undefined}
          />
        ) : (
          <P.PeriodBars
            max={rate ? 100 : Math.max(a.value, b.value)}
            rows={story.points.map((p) => ({ ...p, label: String(p.year) }))}
          />
        ),
      foot: (
        <>
          <p className="dn-change">
            {index === 5
              ? populationChange(place)
              : (rate
                  ? T.signed(change) + " percentage points"
                  : (change > 0 ? "+" : "") +
                    number.format(change) +
                    (a.value ? " · " + T.change(story.points, 0, 1) : "")) +
                " since 2011"}
          </p>
          <small>{boundaries}</small>
        </>
      ),
    }),
  };
}

function Slope({
  place,
  points,
  nepal,
}: {
  place: Place;
  points: Story["points"];
  nepal?: Story["points"];
}) {
  const lines = nepal ? [points, nepal] : [points];
  const values = lines.flat().map((p) => p.value);
  const low = Math.max(0, Math.floor((Math.min(...values) - 6) / 10) * 10);
  const high = Math.min(100, Math.ceil((Math.max(...values) + 6) / 10) * 10);
  const y = (v: number) => 186 - (152 * (v - low)) / (high - low);
  const x = [96, 368];
  return (
    <figure className="dn-literacy">
      <div>
        <span>{place.name}</span>
        {nepal && <span>Nepal</span>}
      </div>
      <svg
        viewBox="0 0 464 226"
        role="img"
        aria-label={
          place.name +
          (nepal ? " and Nepal" : "") +
          " literacy rates at the two censuses"
        }
      >
        {Array.from({ length: (high - low) / 10 + 1 }, (_, i) => low + i * 10).map(
          (t) => (
            <line
              key={t}
              x1="90"
              x2="374"
              y1={y(t)}
              y2={y(t)}
              stroke={T.rule}
              strokeDasharray="3 4"
            />
          ),
        )}
        {lines.map((line, i) => {
          const color = i ? T.muted : T.blue;
          return (
            <g key={i} fill={color} fontSize="17">
              <line
                x1={x[0]}
                x2={x[1]}
                y1={y(line[0].value)}
                y2={y(line[1].value)}
                stroke={color}
                strokeWidth={i ? 2 : 4}
                strokeDasharray={i ? "5 5" : undefined}
              />
              {line.map((p, j) => {
                const other = lines[1 - i]?.[j].value;
                const gap = other === undefined ? 99 : y(p.value) - y(other);
                const shift = gap === 0 ? i * 24 - 12 : Math.sign(gap) * 12;
                return (
                  <g key={p.year}>
                    <circle
                      cx={x[j]}
                      cy={y(p.value)}
                      r={i ? 5 : 7}
                      fill={i ? "white" : color}
                      stroke={color}
                      strokeWidth="2"
                    />
                    <text
                      x={x[j] + (j ? 14 : -14)}
                      y={y(p.value) + (Math.abs(gap) < 22 ? shift : 0) + 6}
                      textAnchor={j ? "start" : "end"}
                    >
                      {p.text}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {points.map((p, i) => (
          <text key={p.year} x={x[i]} y="218" textAnchor="middle">
            {p.year}
          </text>
        ))}
      </svg>
    </figure>
  );
}

/** The place's own gap, then the same gap in each place beside or below it. */
function bySex(c: Context): Option {
  const { place } = c;
  const rates = (p: Place) => ({ place: p, women: p.values[6], men: p.values[7] });
  const all = place.values[0];
  const { women, men } = rates(place);
  const others = (place.level ? c.siblings : c.provinces)
    .map(rates)
    .sort((a, b) => b.men - b.women - (a.men - a.women));
  // Seven rows around the chosen place, as in the ranking. The table has all.
  const at = others.findIndex((r) => r.place.id === place.id);
  const start = Math.max(0, Math.min(at - 3, others.length - 7));
  const gap = (w: number, m: number) => T.signed(m - w) + " pp";
  return {
    id: "sex",
    name: "By sex",
    view: () => ({
      label: "Gap: " + Math.abs(men - women).toFixed(1) + " percentage points",
      head: ["Place", "All", "Women", "Men", "Men less women"],
      rows: [rates(place), ...others.filter((r) => r.place.id !== place.id)].map(
        (r) => [
          placeLink(c, r.place),
          ...[r.place.values[0], r.women, r.men].map((v) => v.toFixed(1) + "%"),
          gap(r.women, r.men),
        ],
      ),
      chart: (
        <>
          <P.SexGap women={women} all={all} men={men} />
          {others.length > 1 && (
            <>
              <p className="dn-read">
                {place.level
                  ? levels[place.level] + " in " + c.parent!.name
                  : "The seven provinces"}
                , widest gap first
              </p>
              {later(
                <SexRows
                  rows={others.slice(start, start + 7)}
                  own={place}
                  pick={c.pick}
                />,
              )}
            </>
          )}
        </>
      ),
      note:
        "People aged five and over." +
        (others.length > 7 ? " The table lists every place." : ""),
    }),
  };
}

function pyramid(c: Context): Option {
  return {
    id: "age",
    name: "Age & sex",
    parts: (d) => ({
      label: "Population by age and sex",
      chart: (
        <PopulationPyramid
          place={c.place}
          table={c.table}
          census={d.ages}
          projection={d.projection}
          nepal={d.nepal}
        />
      ),
    }),
  };
}

/** Composition first, then the same rows in rank order. */
function household(c: Context, name: "water" | "toilet", note: string): Option[] {
  const label = name === "water" ? "Main drinking water source" : "Type of toilet";
  const view = (d: Breakdown, sorted: boolean): View => {
    const rows = partsOf(name, d[name]);
    const list = sorted ? P.ranked(rows) : rows;
    const whole = P.total(rows);
    return {
      label,
      head: [label, "Households", "Share"],
      rows: shareRows(list),
      chart: sorted ? (
        <P.PartList look="bars" rows={list} whole={whole} />
      ) : (
        <>
          <P.StackRail rows={rows} />
          <P.PartList look="keys" rows={rows} whole={whole} />
        </>
      ),
      note: note + " Institutional households are not counted here.",
    };
  };
  return [
    { id: "parts", name: "Composition", parts: (d) => view(d, false) },
    { id: "ranked", name: "Ranked", parts: (d) => view(d, true) },
  ];
}

function disability(c: Context, sex: Sex): Option {
  return {
    id: "sex-" + sex,
    name: sex,
    parts: (d) => {
      const rows = partsOf("disability", d.disability, sex);
      const whole = P.total(rows);
      const types = P.ranked(rows.slice(0, 12));
      const reported = P.total(types);
      return {
        label: "Reported disability types",
        head: ["Response", "People", "Share"],
        rows: shareRows(rows, whole),
        chart: (
          <>
            <p className="dn-read">
              <b>{number.format(reported)}</b> of {number.format(whole)}{" "}
              {sex === "All" ? "people" : sex.toLowerCase()} reported a disability (
              {P.share(reported, whole)}).
            </p>
            <P.PartList look="bars" rows={types.slice(0, 6)} whole={whole} />
          </>
        ),
        note: "The six most reported types, as a share of this group. The table includes every response.",
      };
    },
  };
}

function education(sex: Sex): Option {
  return {
    id: "sex-" + sex,
    name: sex,
    parts: (d) => {
      const rows = partsOf("education", d.education, sex);
      const whole = P.total(rows);
      return {
        label: "Highest level completed",
        head: ["Level", "People", "Share"],
        rows: shareRows(rows),
        chart: <P.PartList look="dots" rows={rows} whole={whole} />,
        note:
          "Shares use the " +
          number.format(whole) +
          " people in this census table. Its coverage differs from the literacy rate.",
      };
    },
  };
}

function flows(name: "destinations" | "reasons"): Option[] {
  const label = name === "destinations" ? "Destination" : "Reported reason";
  const note =
    name === "destinations"
      ? "The largest six groups are shown apart. The table has them all."
      : "Each person is counted once.";
  return [
    {
      id: name,
      name: name === "destinations" ? "Destinations" : "Reasons",
      parts: (d) => {
        const rows = P.ranked(partsOf(name, d[name]));
        return {
          label: "Width shows the number abroad",
          head: [label, "People", "Share"],
          rows: shareRows(rows),
          chart: <P.Ribbon rows={pooled(rows)} noun="people reported abroad" />,
          note,
        };
      },
    },
    {
      id: name + "-all",
      name: name === "destinations" ? "All destinations" : "All reasons",
      parts: (d) => {
        const rows = P.ranked(partsOf(name, d[name]));
        return {
          label,
          head: [label, "People", "Share"],
          rows: shareRows(rows),
          chart: <P.PartList look="bars" rows={rows} whole={P.total(rows)} />,
        };
      },
    },
  ];
}

const abroadBySex: Option = {
  id: "abroad-sex",
  name: "By sex",
  parts: (d) => {
    const rows = (["Men", "Women"] as const).map((sex) => ({
      name: sex,
      color: sex === "Men" ? T.blue : "#148578",
      value: P.total(partsOf("destinations", d.destinations, sex)),
    }));
    return {
      label: "People abroad by sex",
      head: ["Sex", "People", "Share"],
      rows: shareRows(rows),
      chart: (
        <>
          <P.StackRail rows={rows} />
          <P.PartList look="keys" rows={rows} whole={P.total(rows)} />
        </>
      ),
    };
  },
};

function censusOptions(c: Context): Option[] {
  const { place, parent, index: i } = c;
  const v = place.values;
  const top = place.level === 0;
  const past = i < place.prior.length ? [history(c)] : [];
  const map = districtMap(c, i);
  const among = peers(
    c,
    (p) => ({ value: p.values[i], text: display(p.values[i], i) }),
    percent(i),
  );
  const provinces = () =>
    percent(i)
      ? provinceRates(c, i)
      : provinceBars(c, (p) => ({
          value: p.values[i],
          text: display(p.values[i], i),
        }));
  const ofParent = (label: string) =>
    parent
      ? [within("now", label, v[i], parent.values[i], "Total for " + parent.name)]
      : [];
  switch (i) {
    case 0:
      return top
        ? [...past, ...map, bySex(c), provinces()]
        : [...past, ...rateLevels(c, i), ...map, bySex(c), ...among];
    case 1:
      return [
        ...past,
        ...ofParent("Share of households in " + parent?.name),
        ...(top ? [provinces()] : among),
      ];
    case 2:
      return [
        ...past,
        ...flows("destinations"),
        abroadBySex,
        ...(top
          ? [provinces()]
          : ofParent("Share of people abroad from " + parent?.name)),
        ...among,
      ];
    case 3:
      return [
        ...past,
        within(
          "now",
          "Share aged five and over",
          v[3],
          v[5],
          (place.level === 3 ? "People in households in " : "Residents of ") +
            place.name,
        ),
        ...(top ? [provinces()] : among),
      ];
    case 4: {
      const rows: [P.Part, P.Part] = [
        { name: "Able to read and write", value: v[4] },
        { name: "Everyone else aged 5+", value: v[3] - v[4] },
      ];
      return [
        ...past,
        {
          id: "now",
          name: "Overview",
          view: () => ({
            label: "Literacy among people aged 5 and over",
            head: ["Group", "People", "Share"],
            rows: shareRows(rows),
            chart: <P.Division rows={rows} />,
          }),
        },
        ...(top ? [provinces()] : among),
      ];
    }
    case 5: {
      if (top) {
        const rows = c.provinces
          .map((p) => ({ place: p, value: p.values[5], text: display(p.values[5], 5) }))
          .sort((a, b) => b.value - a.value);
        const table = {
          head: ["Province", "People", "Share", "Literacy"],
          rows: rows.map((r) => [
            r.place.name,
            r.text,
            P.share(r.value, v[5]),
            display(r.place.values[0], 0),
          ]),
        };
        return [
          ...past,
          pyramid(c),
          {
            id: "provinces",
            name: "Provinces",
            view: () => ({
              ...table,
              label: "Circle area shows population",
              chart: later(<ProvinceCircles rows={rows} whole={v[5]} />),
            }),
          },
          {
            id: "scatter",
            name: "Population and literacy",
            view: () => ({
              ...table,
              label: "Population and literacy",
              chart: later(<ProvinceScatter rows={rows} />),
              note: "Seven provinces cannot show whether one figure drives the other.",
            }),
          },
        ];
      }
      const up = parent!;
      // Local counts cover households, so compare them with the same group.
      const whole =
        place.level === 3
          ? c.siblings.reduce((n, p) => n + p.values[5], 0)
          : up.values[5];
      const basis =
        place.level === 3
          ? "People in households in " + up.name + " district"
          : "People counted in " + up.name;
      return [
        ...past,
        pyramid(c),
        ...(whole
          ? [
              within(
                "now",
                "Share of " + up.name + (place.level === 3 ? " district" : ""),
                v[5],
                whole,
                basis,
                <p className="dn-change">
                  {populationChange(place)}
                  <br />
                  {up.name} · {populationChange(up)}
                </p>,
              ),
            ]
          : []),
        ...among,
      ];
    }
    case 8:
      return [
        ...household(
          c,
          "water",
          "The census records the source, not the quality of the water.",
        ),
        ...(top ? [...map, provinces()] : [...rateLevels(c, i), ...map, ...among]),
      ];
    case 11:
      return [
        ...household(
          c,
          "toilet",
          "The census records the type of toilet each household uses.",
        ),
        ...(top ? [...map, provinces()] : [...rateLevels(c, i), ...map, ...among]),
      ];
    case 13:
      return [
        disability(c, "All"),
        disability(c, "Women"),
        disability(c, "Men"),
        ...(top ? [...map, provinces()] : [...rateLevels(c, i), ...map, ...among]),
      ];
    case 15:
      return [
        ...flows("reasons"),
        ...(top ? [...map, provinces()] : [...rateLevels(c, i), ...map, ...among]),
      ];
    default:
      return top ? [provinces(), ...map] : [...rateLevels(c, i), ...map, ...among];
  }
}

const seriesView = (
  story: Story,
  style: "line" | "area" | "stems",
  note?: ReactNode,
  points = story.points,
  name = story.title,
): View => ({
  label: name,
  head: ["Period", "Value", "Status", "Change"],
  rows: T.timeRows(points, story.status),
  chart: (
    <T.Timeline
      key={name}
      name={name}
      points={points}
      style={style}
      status={story.status}
    />
  ),
  note,
});

const areas = [
  "gdp_per_capita_usd",
  "remittances_percent_gdp",
  "internet_users_pct",
  "remittances_received_usd",
];

function fiscalOptions(c: Context): Option[] | undefined {
  const { story, place } = c;
  const latest = (p: Place) =>
    fiscalStories(p)
      .find((s) => s.id === story.id)
      ?.points.at(-1);
  const top = place.level === 0;
  const among = peers(
    c,
    (p) => {
      const own = story.points.at(-1);
      const v = latest(p);
      return v && v.year === own?.year ? v : undefined;
    },
    false,
  );
  const short = (label = "") => label.match(/\d{4}\/\d\d/)?.[0] ?? label;
  switch (story.id) {
    case "federal_transfers_to_local_governments":
      return [
        {
          id: "pairs",
          name: "Allocated and actual",
          parts: (d) => {
            const rows = d.grants.map((g, i) => ({
              year: short(story.points[i].label),
              planned: g.types.reduce((a, b) => a + b, 0),
              actual: g.actual,
            }));
            return {
              label: "Federal transfers, NPR",
              head: ["Fiscal year", "Allocated", "Actual"],
              rows: rows.map((r) => [
                r.year,
                number.format(r.planned),
                r.actual == null ? "Not reported" : number.format(r.actual),
              ]),
              chart: later(<GrantPairs rows={rows} format={npr} />),
              note:
                "Actual transfers are reported for two of the four years. A missing amount is not zero." +
                (place.level < 3 ? " " + localSum(place) : ""),
            };
          },
        },
        {
          id: "types",
          name: "By type",
          parts: (d) => {
            const names = ["Equalization", "Conditional", "Special", "Complementary"];
            const years = d.grants.map((g, i) => {
              const parts = g.types.map((value, j) => ({ name: names[j], value }));
              return {
                year: short(story.points[i].label),
                text: npr(P.total(parts)),
                parts,
              };
            });
            return {
              label: "Grant allocations by type, NPR",
              head: ["Type", ...years.map((y) => y.year)],
              rows: names.map((n, j) => [
                n,
                ...years.map((y) => number.format(y.parts[j].value)),
              ]),
              chart: later(<YearStacks years={years} noun="Allocated" format={npr} />),
              note: "Allocations are planned transfers.",
            };
          },
        },
        ...perPerson(c, latest),
        ...(top ? [provinceBars(c, latest)] : among),
      ];
    case "local_government_expenditure":
      return [
        {
          id: "history",
          name: "History",
          view: () =>
            seriesView(story, "stems", place.level < 3 ? localSum(place) : undefined),
        },
        ...perPerson(c, latest),
        ...(top
          ? [
              {
                id: "provinces",
                name: "By province",
                view: () => {
                  const years = story.points.map((point) => {
                    const parts = c.provinces.map((p) => ({
                      name: p.name,
                      value:
                        p.finance.find(
                          (f) => f.id === story.id && f.year === point.year,
                        )?.value ?? 0,
                    }));
                    return { year: short(point.label), text: point.text, parts };
                  });
                  return {
                    label: "Local spending by province, actual",
                    head: ["Province, NPR", ...years.map((y) => y.year)],
                    rows: c.provinces.map((p, i) => [
                      p.name,
                      ...years.map((y) => number.format(Math.round(y.parts[i].value))),
                    ]),
                    chart: later(
                      <YearStacks years={years} noun="Amount and share" format={npr} />,
                    ),
                    note: localSum(place),
                  };
                },
              },
            ]
          : among),
      ];
    case "gdp_current_npr":
      return [
        { id: "history", name: "History", view: () => seriesView(story, "stems") },
        ...(top ? [provinceBars(c, latest)] : among),
      ];
    case "cpi_inflation_fiscal_year": {
      return [
        { id: "history", name: "All items", view: () => seriesView(story, "area") },
        {
          id: "groups",
          name: "Food and non-food",
          parts: (d) => {
            const prices = d.prices!;
            const lines = [
              { name: "Food", color: "#aa5c37", values: prices.food },
              { name: "All items", color: T.blue, values: prices.all },
              { name: "Non-food", color: "#148578", values: prices.services },
            ];
            return {
              label: "Annual average change in prices",
              head: ["Fiscal year", ...lines.map((l) => l.name)],
              rows: story.points.map((p, i) => [
                T.when(p),
                ...lines.map((l) => l.values[i].toFixed(2) + "%"),
              ]),
              chart: later(
                <Lines years={story.points.map((p) => short(p.label))} lines={lines} />,
              ),
              note: "Food includes beverages. Non-food includes services.",
            };
          },
        },
      ];
    }
  }
}

function seriesOptions(c: Context): Option[] {
  const { story } = c;
  const last = story.points.at(-1);
  const gaps = story.points.some(
    (p, i) => i > 0 && p.year - story.points[i - 1].year > 1,
  );
  const out: Option[] = [
    {
      id: "history",
      name: "History",
      view: () =>
        seriesView(
          story,
          areas.includes(story.id) ? "area" : "line",
          gaps ? "Breaks in the line mark years without a figure." : undefined,
        ),
    },
  ];
  if (!last || story.points.length < 2) return last ? out : [];
  if (story.id === "life_expectancy_at_birth")
    out.push({
      id: "ends",
      name: "Then and now",
      view: () => ({
        label: "Life expectancy at birth, years",
        head: ["Year", "Life expectancy"],
        rows: [story.points[0], last].map((p) => [p.year, p.text]),
        chart: later(<Endpoints points={story.points} />),
        note: "The bar marks the difference between two estimates, not the years between them.",
      }),
    });
  return out;
}

function seatOptions(c: Context): Option[] {
  return [
    {
      id: "seats",
      name: "Winning parties",
      parts: (d) => {
        const seats = d.seats ?? [];
        const counts = new Map<string, P.Part>();
        for (const [, party, name] of seats) {
          const row = counts.get(party) ?? {
            name,
            value: 0,
            color: c.colors[party] ?? "#636f80",
          };
          row.value++;
          counts.set(party, row);
        }
        return {
          label: "One square per constituency",
          head: ["Constituency", "Winning party"],
          rows: seats.map(([seat, , name]) => [seat, name]),
          chart: later(<SeatSquares rows={P.ranked([...counts.values()])} />),
          note: "Directly elected seats only.",
        };
      },
    },
  ];
}

export function optionsFor(c: Context): Option[] {
  if (c.story.id === "hor_fptp_seats_won") return seatOptions(c);
  if (c.story.id === "population_by_education_level")
    return [
      education("All"),
      education("Women"),
      education("Men"),
      ...peers(
        c,
        (p) => ({ value: p.education, text: number.format(p.education) }),
        false,
      ),
    ];
  // Age and sex shares population's views, so both read the same two censuses.
  if (c.index >= 0)
    return censusOptions({ ...c, story: censusStory(c.place, c.index) });
  return fiscalOptions(c) ?? seriesOptions(c);
}
