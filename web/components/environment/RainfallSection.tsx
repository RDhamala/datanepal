import {
  childrenOf,
  country,
  metricMapFor,
  places,
  rainfallFor,
  units,
  type Place,
  type Rainfall,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { againstAverage } from "@/lib/rainfall";
import { RainYears } from "./RainYears";
import "@/app/(en)/charts.css";

/*
  Rainfall: was the last monsoon unusual, when does the rain come, and where
  does most of it fall. Provinces and districts only; WFP publishes nothing
  for local governments, so their pages carry no rainfall section rather than
  their district's figure under their own name.
*/

const SOURCE = "World Food Programme";
const STATUS = "Satellite estimates";
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const MONSOON = [5, 6, 7, 8];

const mm = (v: number) => `${formatNumber(Math.round(v))} mm`;
const signed = (v: number, of: number) => {
  const d = Math.round((100 * (v - of)) / of);
  return d === 0 ? "0%" : `${d > 0 ? "+" : "−"}${Math.abs(d)}%`;
};

const About = ({ nepal = false }: { nepal?: boolean }) => (
  <>
    Estimates from satellite images corrected with rain gauges, on a grid of about 5 km
    (CHIRPS version 2). The World Food Programme averages the grid inside each province
    and district, using today&rsquo;s boundaries for every year.
    {nepal && " Nepal’s figure is worked out here from the seven provinces."} A rain
    gauge in one town can read far higher or lower than the average around it. The
    long-run average covers 1989 to 2018, and the monsoon is June to September.
  </>
);

type Row = { place: Place; rain: Rainfall };

const rowsOf = async (list: Place[]): Promise<Row[]> =>
  (
    await Promise.all(
      list.map(async (place) => ({ place, rain: await rainfallFor(place.place_id) })),
    )
  )
    .filter((r): r is Row => r.rain !== null)
    .sort((a, b) => b.rain.averageYear - a.rain.averageYear);

/** The latest monsoon in one sentence, and the extremes it sits between. */
function monsoonFinding(rain: Rainfall): string {
  const latest = rain.monsoon.at(-1)!;
  const sorted = [...rain.monsoon].sort((a, b) => a.mm - b.mm);
  const [dry, wet] = [sorted[0], sorted.at(-1)!];
  return `The ${latest.year} monsoon brought ${mm(latest.mm)}, ${againstAverage(latest.mm, rain.averageMonsoon)}. The driest since ${rain.monsoon[0].year} was ${dry.year} and the wettest ${wet.year}.`;
}

function MonsoonChart({
  name,
  rain,
  nepal,
}: {
  name: string;
  rain: Rainfall;
  nepal: boolean;
}) {
  const annual = new Map(rain.annual.map((y) => [y.year, y.mm]));
  return (
    <ChartFrame
      title={`Monsoon rain against the average, ${rain.monsoon[0].year} to ${rain.monsoon.at(-1)!.year}`}
      finding={monsoonFinding(rain)}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={<About nepal={nepal} />}
      table={
        <KitTable
          caption={`Rainfall in ${name} by year, in millimetres`}
          minWidth="min-w-[26rem]"
          columns={[
            { label: "Year" },
            { label: "June to September", numeric: true },
            { label: "Against average", numeric: true },
            { label: "Whole year", numeric: true },
          ]}
          rows={[...rain.monsoon].reverse().map((y) => ({
            key: String(y.year),
            cells: [
              y.year,
              formatNumber(Math.round(y.mm)),
              signed(y.mm, rain.averageMonsoon),
              annual.has(y.year) ? formatNumber(Math.round(annual.get(y.year)!)) : "—",
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note">
          0% is the 1989 to 2018 average, {mm(rain.averageMonsoon)}.
        </p>
        <RainYears
          name={`Monsoon rain in ${name}`}
          years={rain.monsoon}
          average={rain.averageMonsoon}
        />
      </div>
    </ChartFrame>
  );
}

function MonthsChart({
  name,
  rain,
  nepal,
}: {
  name: string;
  rain: Rainfall;
  nepal: boolean;
}) {
  const max = Math.max(...rain.months);
  const share = Math.round((100 * rain.averageMonsoon) / rain.averageYear);
  const finding = `${share}% of the rain in an average year falls from June to September.`;
  const [base, height, step] = [192, 160, 38];
  return (
    <ChartFrame
      title="Rain in an average year, by month"
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status={`${STATUS}, 1989 to 2018 average`}
      about={<About nepal={nepal} />}
      table={
        <KitTable
          caption={`Average rainfall in ${name} by month, 1989 to 2018, in millimetres`}
          columns={[{ label: "Month" }, { label: "Rain (mm)", numeric: true }]}
          rows={rain.months.map((v, i) => ({
            key: MONTHS[i],
            cells: [MONTHS[i], v.toFixed(1)],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note">Millimetres. Darker columns are the monsoon.</p>
        <svg
          viewBox="0 0 464 220"
          role="img"
          aria-label={`Average rain by month in ${name}. ${finding}`}
        >
          {rain.months.map((v, i) => {
            const h = (height * v) / max;
            const x = 4 + step * (i + 0.5);
            return (
              <g key={MONTHS[i]}>
                <rect
                  x={x - 14}
                  width="28"
                  y={base - h}
                  height={h}
                  fill={MONSOON.includes(i) ? readerBlue : "#94b5d5"}
                />
                <text x={x} y={base - h - 7} textAnchor="middle">
                  {Math.round(v)}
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

/** An average year in each place, wettest first, with Nepal marked. */
function PlacesChart({
  rows,
  nepal,
  byId,
  focusId,
  title,
}: {
  rows: Row[];
  nepal: Rainfall;
  byId: Map<string, Place>;
  focusId?: string;
  title: string;
}) {
  const max = Math.max(nepal.averageYear, ...rows.map((r) => r.rain.averageYear));
  const [wet, dry] = [rows[0], rows.at(-1)!];
  return (
    <ChartFrame
      title={title}
      finding={
        rows.length > 1
          ? `${wet.place.name_en} is the wettest, with ${mm(wet.rain.averageYear)} in an average year, and ${dry.place.name_en} the driest, with ${mm(dry.rain.averageYear)}.`
          : undefined
      }
      accent={readerBlue}
      source={SOURCE}
      status={`${STATUS}, 1989 to 2018 average`}
      about={<About nepal />}
      table={
        <KitTable
          caption={`${title}, in millimetres`}
          highlight={focusId}
          columns={[
            { label: "Place" },
            { label: "Average year (mm)", numeric: true },
            { label: "Against Nepal", numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: r.place.place_id,
            cells: [
              r.place.name_en,
              formatNumber(Math.round(r.rain.averageYear)),
              signed(r.rain.averageYear, nepal.averageYear),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <div className="dn-groups">
          <p className="dn-note">
            Dashed line: Nepal, {mm(nepal.averageYear)}. Percentages compare with it.
          </p>
          <ul aria-label={title}>
            {rows.map((r) => (
              <li key={r.place.place_id}>
                <span>
                  <Link
                    href={hrefOf(r.place, byId)}
                    aria-current={r.place.place_id === focusId ? "page" : undefined}
                  >
                    {r.place.name_en}
                  </Link>
                </span>
                <strong>{mm(r.rain.averageYear)}</strong>
                <small>{signed(r.rain.averageYear, nepal.averageYear)}</small>
                <div aria-hidden="true">
                  <i style={{ width: `${(100 * r.rain.averageYear) / max}%` }} />
                  <em style={{ left: `${(100 * nepal.averageYear) / max}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </ChartFrame>
  );
}

/** The place-page section, for Nepal, a province or a district. */
export async function PlaceRainfall({ place }: { place: Place }) {
  const [rain, np, all] = await Promise.all([
    rainfallFor(place.place_id),
    country(),
    places(),
  ]);
  const nepal = np && (await rainfallFor(np.place_id));
  if (!rain || !nepal) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const district = place.place_type === "district";
  const parent = district ? byId.get(place.parent_place_id!)! : place;
  const rows = await rowsOf(await childrenOf(parent.place_id));
  const isNepal = place.place_type === "country";
  const title = isNepal
    ? "An average year in each province"
    : `An average year in the districts of ${parent.name_en} Province`;

  return (
    <Section
      id="rainfall"
      title="Rainfall"
      preview={{
        text: `An average year brings ${mm(rain.averageYear)} of rain. The ${rain.monsoon.at(-1)!.year} monsoon was ${againstAverage(rain.monsoon.at(-1)!.mm, rain.averageMonsoon)}.`,
      }}
      link={{ href: "/indicators/rainfall-annual/", label: "Rainfall across Nepal" }}
    >
      <MonsoonChart name={place.name_en} rain={rain} nepal={isNepal} />
      <MonthsChart name={place.name_en} rain={rain} nepal={isNepal} />
      <PlacesChart
        rows={rows}
        nepal={nepal}
        byId={byId}
        focusId={district ? place.place_id : undefined}
        title={title}
      />
    </Section>
  );
}

/** The national view, on the Environment hub and the indicator page. */
export async function RainfallSection({ title = "Rainfall" }: { title?: string } = {}) {
  const [np, all, us] = await Promise.all([country(), places(), units()]);
  const nepal = np && (await rainfallFor(np.place_id));
  if (!nepal || !np) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districts = all.filter((p) => p.place_type === "district");
  const [provinceRows, districtRows, shapes] = await Promise.all([
    rowsOf(all.filter((p) => p.place_type === "province")),
    rowsOf(districts),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districts, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const latest = nepal.monsoon.at(-1)!;
  const [wet, dry] = [districtRows[0], districtRows.at(-1)!];
  const style = { accent: readerBlue, ramp: fiveShades };

  return (
    <Section
      id="rainfall"
      title={title}
      sub={`An average year brings ${mm(nepal.averageYear)} of rain across Nepal. The ${latest.year} monsoon was ${againstAverage(latest.mm, nepal.averageMonsoon)}.`}
    >
      <div className="grid gap-16">
        {shapes && (
          <div>
            <h3 className="cf-title">Rainfall by district</h3>
            <p className="cf-finding">
              From {mm(dry.rain.averageYear)} in {dry.place.name_en} to{" "}
              {mm(wet.rain.averageYear)} in {wet.place.name_en} in an average year.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "average_year",
                  label: "Average year",
                  unit: us.find((u) => u.unit_id === "millimetres"),
                  values: Object.fromEntries(
                    districtRows.map((r) => [
                      r.place.place_id,
                      Math.round(r.rain.averageYear),
                    ]),
                  ),
                },
                {
                  id: "latest_monsoon",
                  label: `${latest.year} monsoon, as a share of the average`,
                  unit: us.find((u) => u.unit_id === "percent"),
                  values: Object.fromEntries(
                    districtRows.map((r) => [
                      r.place.place_id,
                      (100 * r.rain.monsoon.at(-1)!.mm) / r.rain.averageMonsoon,
                    ]),
                  ),
                },
              ]}
              rows={districts.map((d) => ({
                placeId: d.place_id,
                name: d.name_en,
                nameNe: d.name_ne,
                href: hrefOf(d, byId),
              }))}
              width={shapes.width}
              height={shapes.height}
              noun="districts"
              bins="quantile"
              source={`${SOURCE} · ${STATUS}`}
              styles={{ average_year: style, latest_monsoon: style }}
            />
          </div>
        )}
        <MonsoonChart name="Nepal" rain={nepal} nepal />
        <MonthsChart name="Nepal" rain={nepal} nepal />
        <PlacesChart
          rows={provinceRows}
          nepal={nepal}
          byId={byId}
          title="An average year in each province"
        />
      </div>
    </Section>
  );
}
