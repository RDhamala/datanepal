import { formatNumber } from "@/lib/format";
import { tourism, type Permits, type TourismSplit } from "@/lib/tourism";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import { PartList } from "@/components/reader/parts";
import "@/app/(en)/charts.css";

/*
  Who comes to Nepal, when, and why, and which parks they visit: the Ministry
  of Culture, Tourism & Civil Aviation's tourism statistics, on the Tourism hub.
  The yearly total and its line are the hub's own; these are the breakdowns
  only this dataset has.
*/

const SOURCE = "Ministry of Culture, Tourism & Civil Aviation";
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const LONG_MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
const ARRIVALS_ABOUT =
  "Foreign visitors as the Department of Immigration counts them at entry, by air and overland. A visit, not a visitor: someone who comes twice is counted twice.";

/** The same rounding as the bars' shares, which are drawn on the client. */
const share = (n: number, total: number) => {
  if (!total) return "—";
  const p = (100 * n) / total;
  return n && p < 0.1 ? "<0.1%" : p.toFixed(1) + "%";
};

const inOne = (part: number, whole: number) => {
  const n = Math.round(whole / part);
  return n <= 1 ? "most" : `1 in ${n}`;
};

function MonthsChart({
  months,
  before,
}: {
  months: { year: number; values: number[] };
  before: { year: number; values: number[] } | null;
}) {
  const { year, values } = months;
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const [busiest, quietest] = [order[0], order.at(-1)!];
  const finding = `${LONG_MONTHS[busiest.i]} was the busiest month, with ${formatNumber(busiest.v)} arrivals; ${LONG_MONTHS[quietest.i]} the quietest, with ${formatNumber(quietest.v)}.`;
  const max = Math.max(...values, ...(before?.values ?? []));
  const [base, height, step] = [192, 160, 38];
  return (
    <ChartFrame
      title={`Tourist arrivals by month, ${year}`}
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status="Counted at entry"
      about={ARRIVALS_ABOUT}
      table={
        <KitTable
          caption={`Tourist arrivals by month, ${before ? `${before.year} and ` : ""}${year}`}
          columns={[
            { label: "Month" },
            ...(before ? [{ label: String(before.year), numeric: true }] : []),
            { label: String(year), numeric: true },
          ]}
          rows={values.map((v, i) => ({
            key: MONTHS[i],
            cells: [
              LONG_MONTHS[i],
              ...(before ? [formatNumber(before.values[i])] : []),
              formatNumber(v),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note">Thousands of arrivals.</p>
        <svg
          viewBox="0 0 464 220"
          role="img"
          aria-label={`Tourist arrivals by month in ${year}. ${finding}`}
        >
          {values.map((v, i) => {
            const h = (height * v) / max;
            const x = 4 + step * (i + 0.5);
            return (
              <g key={MONTHS[i]}>
                <rect
                  x={x - 14}
                  width="28"
                  y={base - h}
                  height={h}
                  rx="1"
                  fill={i === busiest.i ? readerBlue : "#94b5d5"}
                />
                <text x={x} y={base - h - 7} textAnchor="middle">
                  {Math.round(v / 1000)}
                </text>
                <text x={x} y={base + 21} textAnchor="middle">
                  {MONTHS[i]}
                </text>
              </g>
            );
          })}
          <line x1="4" x2="460" y1={base} y2={base} stroke="#4e6175" />
        </svg>
      </div>
    </ChartFrame>
  );
}

function SplitChart({
  title,
  finding,
  split,
  group,
  noun,
  status,
  about,
}: {
  title: string;
  finding: string;
  split: TourismSplit;
  /** Heading of the table's first column. */
  group: string;
  noun: string;
  status: string;
  about: string;
}) {
  const { parts, total, year } = split;
  return (
    <ChartFrame
      title={`${title}, ${year}`}
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status={status}
      about={about}
      table={
        <KitTable
          caption={`${title}, ${year}`}
          columns={[
            { label: group },
            { label: noun, numeric: true },
            { label: "Share", numeric: true },
          ]}
          rows={[
            ...parts.map((p) => ({
              key: p.id,
              cells: [p.name, formatNumber(p.value), share(p.value, total)],
            })),
            {
              key: "all",
              cells: ["Total, as published", formatNumber(total), "100%"],
            },
          ]}
        />
      }
    >
      <div className="dn-chart">
        <PartList look="bars" rows={parts} whole={total} />
      </div>
    </ChartFrame>
  );
}

function PermitsChart({
  year,
  bodies,
  all,
}: {
  year: number;
  bodies: Permits[];
  all: Permits;
}) {
  const [peaks] = bodies;
  return (
    <ChartFrame
      title={`Climbers given a permit, ${year}`}
      finding={`${formatNumber(all.climbers)} climbers in ${formatNumber(all.teams)} teams, ${share(all.women, all.climbers)} of them women. ${share(peaks.climbers, all.climbers)} held permits for the higher expedition peaks.`}
      accent={readerBlue}
      source={SOURCE}
      status="Permits issued"
      about="Permits to climb, not climbs made or summits reached. The Department of Tourism issues them for expedition peaks, among them Everest; the Nepal Mountaineering Association for lower climbing peaks. Guides and support staff are not counted."
      table={
        <KitTable
          caption={`Climbing permits, ${year}`}
          columns={[
            { label: "Permit issued by" },
            { label: "Teams", numeric: true },
            { label: "Climbers", numeric: true },
            { label: "Women", numeric: true },
            { label: "Men", numeric: true },
          ]}
          rows={[...bodies, { ...all, name: "Both" }].map((b) => ({
            key: b.id,
            cells: [
              b.name,
              formatNumber(b.teams),
              formatNumber(b.climbers),
              formatNumber(b.women),
              formatNumber(b.men),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <PartList
          look="bars"
          rows={bodies.map((b) => ({ name: b.name, value: b.climbers }))}
          whole={all.climbers}
        />
      </div>
    </ChartFrame>
  );
}

export async function TourismSection() {
  const t = await tourism();
  if (!t) return null;
  const { nationality, purpose, parks } = t;
  const top = nationality.parts[0];
  const holiday = purpose.parts[0];
  const park = parks.parts[0];
  // Spring and autumn, the trekking seasons: March, April, October, November.
  const seasons = [2, 3, 9, 10].reduce((n, i) => n + t.months.values[i], 0);
  const ofYear = t.months.values.reduce((n, v) => n + v, 0);
  return (
    <Section
      id="visitors"
      title="Visitors"
      sub={`${formatNumber(ofYear)} arrivals in ${t.months.year}, ${share(seasons, ofYear)} of them in March, April, October and November.`}
    >
      <div className="grid gap-16">
        <MonthsChart months={t.months} before={t.monthsBefore} />
        <SplitChart
          title="Tourist arrivals by nationality"
          finding={`${inOne(top.value, nationality.total)} came from ${top.name}.`}
          split={nationality}
          group="Nationality"
          noun="Arrivals"
          status="Counted at entry"
          about={`${ARRIVALS_ABOUT} The ministry names 18 countries and counts the rest together.`}
        />
        <SplitChart
          title="Tourist arrivals by purpose of visit"
          finding={`${share(holiday.value, purpose.total)} came on holiday.`}
          split={purpose}
          group="Purpose"
          noun="Arrivals"
          status="As stated at entry"
          about={`${ARRIVALS_ABOUT} The purpose is the main one the tourist gave on arrival.`}
        />
        <SplitChart
          title="Foreign visitors to national parks and conservation areas"
          finding={`${park.name} had ${formatNumber(park.value)}, ${share(park.value, parks.total)} of all visits.`}
          split={parks}
          group="Protected area"
          noun="Visitors"
          status="Entry permits"
          about="Foreigners who paid to enter, as the Department of National Parks and Wildlife Conservation counts them. Someone who visits two areas is counted in each, and Nepali visitors are not counted."
        />
        <PermitsChart {...t.permits} />
      </div>
    </Section>
  );
}
