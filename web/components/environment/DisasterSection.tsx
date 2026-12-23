import {
  childrenOf,
  country,
  DISASTER_INDICATOR,
  disastersFor,
  metricMapFor,
  places,
  populationOf,
  provinces,
  type DisasterCount,
  type Disasters,
  type Place,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { LOCAL_TYPES } from "@/lib/place";
import type { Unit } from "@/lib/types";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { Timeline } from "@/components/reader/time";
import "@/app/(en)/charts.css";

/*
  Disasters, as recorded in the national register (ADR-0018).

  Deaths lead because they are the steadiest record. The number of incidents
  has risen partly because more of them are entered, so no page calls that a
  rise in disasters. A place without a record is said to have none, never to
  have had no disaster.
*/

const SOURCE = "National Disaster Risk Reduction and Management Authority";
const STATUS = "Recorded incidents";
const KINDS =
  "Fires, floods, landslides, heavy rain, lightning, wind storms and earthquakes reported to the national BIPAD portal, most of them by Nepal Police. Most fires are house fires. People still missing are not counted as deaths.";
const LIMITS =
  "The records depend on someone reporting each incident, and more are reported now than in 2018. They start in 2018, so the 2015 earthquakes are not included.";
const LOCAL_LIMITS =
  "Local figures stop at 2022, because about half of the later records give only the district.";

const About = ({ local = false }: { local?: boolean }) => (
  <>
    {KINDS} {LIMITS} {local && LOCAL_LIMITS}
  </>
);

const people = (n: number, verb: string) =>
  n === 0
    ? `nobody was recorded as ${verb}`
    : n === 1
      ? `1 person was ${verb}`
      : `${formatNumber(n)} people were ${verb}`;
const deathsText = (n: number) => `${formatNumber(n)} ${n === 1 ? "death" : "deaths"}`;
const span = (d: Disasters) => d.label.replace(" to ", " and ");
const placeName = (p: Place) =>
  p.place_type === "district"
    ? `${p.name_en} District`
    : p.place_type === "province"
      ? `${p.name_en} Province`
      : p.name_en;

/** The most of something, and only where one kind clearly has it. */
export function leading(rows: Disasters["hazards"], key: keyof DisasterCount) {
  const [first, second] = [...rows].sort((a, b) => b.count[key] - a.count[key]);
  if (!first?.count[key] || first.count[key] === second?.count[key]) return null;
  return first;
}

const COLUMNS: { key: keyof DisasterCount; label: string }[] = [
  { key: "incidents", label: "Disasters recorded" },
  { key: "deaths", label: "Deaths" },
  { key: "injuries", label: "Injuries" },
  { key: "houses", label: "Houses destroyed" },
];

function CountTable({
  caption,
  first,
  rows,
}: {
  caption: string;
  first: string;
  rows: { name: string; count: DisasterCount }[];
}) {
  return (
    <KitTable
      caption={caption}
      minWidth="min-w-[34rem]"
      columns={[
        { label: first },
        ...COLUMNS.map((c) => ({ label: c.label, numeric: true })),
      ]}
      rows={rows.map((r) => ({
        key: r.name,
        cells: [r.name, ...COLUMNS.map((c) => formatNumber(r.count[c.key]))],
      }))}
    />
  );
}

function Bars({
  rows,
}: {
  rows: { id: string; name: string; value: number; text: string; href?: string }[];
}) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <div className="dn-chart">
      {rows.map((r) => (
        <div className="dn-bar dn-bar-plain dn-bar-counts" key={r.id}>
          <span>{r.href ? <Link href={r.href}>{r.name}</Link> : r.name}</span>
          <div aria-hidden="true">
            <i style={{ width: `${(100 * r.value) / max}%` }} />
          </div>
          <strong>{r.text}</strong>
        </div>
      ))}
    </div>
  );
}

function YearFrame({ d, name }: { d: Disasters; name: string }) {
  const worst = d.years.reduce((a, b) => (b.all.deaths > a.all.deaths ? b : a));
  const cause = leading(worst.hazards, "deaths");
  return (
    <ChartFrame
      title={`Deaths in disasters by year, ${d.label}`}
      finding={
        worst.all.deaths > 0
          ? `The most were in ${worst.year}, with ${deathsText(worst.all.deaths)}${cause ? `, ${cause.count.deaths === worst.all.deaths ? "all" : formatNumber(cause.count.deaths)} of them from ${cause.phrase}` : ""}.`
          : undefined
      }
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={<About />}
      table={
        <CountTable
          caption={`Disasters recorded in ${name} by year`}
          first="Year"
          rows={d.years.map((y) => ({ name: String(y.year), count: y.all }))}
        />
      }
    >
      <div className="dn-chart">
        <Timeline
          name={`Deaths in disasters in ${name}`}
          style="stems"
          nominal="count"
          status="recorded"
          points={d.years.map((y) => ({
            year: y.year,
            value: y.all.deaths,
            text: deathsText(y.all.deaths),
          }))}
        />
      </div>
    </ChartFrame>
  );
}

/** By kind of disaster: deaths, or records where deaths are too few to chart. */
function KindFrame({
  d,
  name,
  measure,
  local = false,
}: {
  d: Disasters;
  name: string;
  measure: "deaths" | "incidents";
  local?: boolean;
}) {
  const rows = [...d.hazards].sort(
    (a, b) =>
      b.count[measure] - a.count[measure] || b.count.incidents - a.count.incidents,
  );
  const top = leading(rows, measure);
  const total = d.total[measure];
  const share = top && `${formatNumber(top.count[measure])} of ${formatNumber(total)}`;
  return (
    <ChartFrame
      title={
        measure === "deaths"
          ? `Deaths by kind of disaster, ${d.label}`
          : `Disasters recorded in ${name}, ${d.label}`
      }
      finding={
        top && total > 1
          ? measure === "deaths"
            ? `${top.plural} caused the most deaths, ${share}.`
            : `The most common kind is ${top.name.toLowerCase()}, ${share}.${local ? " Later records often give only the district." : ""}`
          : undefined
      }
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={<About local={local} />}
      table={
        <CountTable
          caption={`Disasters recorded in ${name} by kind, ${d.label}`}
          first="Kind"
          rows={[
            { name: "All", count: d.total },
            ...rows.map((r) => ({ name: r.name, count: r.count })),
          ]}
        />
      }
    >
      <Bars
        rows={rows.map((r) => ({
          id: r.id,
          name: r.name,
          value: r.count[measure],
          text: formatNumber(r.count[measure]),
        }))}
      />
    </ChartFrame>
  );
}

type Rate = { place: Place; d: Disasters; rate: number };

/** Deaths a year for every 100,000 residents counted in the 2021 census. */
async function ratesOf(list: Place[]): Promise<Rate[]> {
  const rows = await Promise.all(
    list.map(async (place) => {
      const [d, pop] = await Promise.all([
        disastersFor(place.place_id),
        populationOf(place),
      ]);
      return d && pop?.total
        ? { place, d, rate: (1e5 * d.total.deaths) / d.years.length / pop.total }
        : null;
    }),
  );
  return rows.filter((r): r is Rate => r !== null);
}
const highestFirst = (rows: Rate[]) => [...rows].sort((a, b) => b.rate - a.rate);

function RateFrame({
  title,
  finding,
  rows,
  byId,
  noun,
}: {
  title: string;
  finding?: string;
  rows: Rate[];
  byId: Map<string, Place>;
  noun: string;
}) {
  return (
    <ChartFrame
      title={title}
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={
        <>
          The average for {rows[0].d.label}, divided by the 2021 census population. In a
          place with few people one disaster can set the rate. <About />
        </>
      }
      table={
        <KitTable
          caption={`Deaths in disasters, ${noun}, ${rows[0].d.label}`}
          minWidth="min-w-[36rem]"
          columns={[
            { label: "Place" },
            { label: "Deaths a year per 100,000 people", numeric: true },
            ...COLUMNS.map((c) => ({ label: c.label, numeric: true })),
          ]}
          rows={rows.map((r) => ({
            key: r.place.place_id,
            cells: [
              placeName(r.place),
              r.rate.toFixed(1),
              ...COLUMNS.map((c) => formatNumber(r.d.total[c.key])),
            ],
          }))}
        />
      }
    >
      <Bars
        rows={rows.map((r) => ({
          id: r.place.place_id,
          name: r.place.name_en,
          value: r.rate,
          text: r.rate.toFixed(1),
          href: hrefOf(r.place, byId),
        }))}
      />
    </ChartFrame>
  );
}

/** Two charts beside each other once each has the width of a phone or more. */
const PAIR = "grid items-start gap-x-14 gap-y-16 lg:grid-cols-2 [&>*]:min-w-0";

const LINK = {
  href: `/indicators/${DISASTER_INDICATOR.replaceAll("_", "-")}/`,
  label: "Disasters across Nepal",
};

/** The place-page section. */
export async function PlaceDisasters({
  place,
  ancestors,
}: {
  place: Place;
  ancestors: Place[];
}) {
  const own = await disastersFor(place.place_id);
  if (LOCAL_TYPES.includes(place.place_type)) {
    const district = ancestors[0];
    const wider = await disastersFor(district.place_id);
    if (!wider) return null;
    const { total } = own ?? {};
    return (
      <Section
        id="disasters"
        title="Disasters"
        preview={{
          text: total
            ? `${formatNumber(total.incidents)} ${total.incidents === 1 ? "disaster was" : "disasters were"} recorded in ${place.name_en} from ${own!.label}: ${people(total.deaths, "killed")}, and ${formatNumber(total.houses)} ${total.houses === 1 ? "house was" : "houses were"} recorded as destroyed.`
            : `The national register has no disaster recorded in ${place.name_en} from 2018 to 2022. That means none was reported, not that none happened. The chart shows ${placeName(district)}.`,
        }}
        link={LINK}
      >
        {own && <KindFrame d={own} name={place.name_en} measure="incidents" local />}
        <KindFrame d={wider} name={placeName(district)} measure="incidents" />
      </Section>
    );
  }
  if (!own) return null;

  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const isNepal = place.place_type === "country";
  const isDistrict = place.place_type === "district";
  const rates = isDistrict
    ? await ratesOf([place, ...ancestors])
    : highestFirst(
        await ratesOf(
          (await childrenOf(place.place_id)).filter((p) =>
            ["province", "district"].includes(p.place_type),
          ),
        ),
      );
  const noun = isNepal ? "provinces" : "districts";
  const { total } = own;
  return (
    <Section
      id="disasters"
      title="Disasters"
      preview={{
        text: `Between ${span(own)}, ${people(total.deaths, "killed")} in disasters in ${placeName(place)}, and ${formatNumber(total.houses)} houses were recorded as destroyed.`,
      }}
      link={LINK}
    >
      <YearFrame d={own} name={placeName(place)} />
      <div className={PAIR}>
        <KindFrame d={own} name={placeName(place)} measure="deaths" />
        {rates.length > 1 && (
          <RateFrame
            title="Deaths a year per 100,000 people"
            finding={
              isDistrict
                ? undefined
                : `Highest in ${rates[0].place.name_en}, ${rates[0].rate.toFixed(1)}, and lowest in ${rates.at(-1)!.place.name_en}, ${rates.at(-1)!.rate.toFixed(1)}.`
            }
            rows={rates}
            byId={byId}
            noun={
              isDistrict
                ? `${placeName(place)} and the areas it belongs to`
                : `${noun} of ${placeName(place)}`
            }
          />
        )}
      </div>
    </Section>
  );
}

const PER_100K: Unit = {
  unit_id: "deaths_per_100000_a_year",
  unit_kind: "ratio",
  symbol: null,
  name_en: "deaths a year per 100,000 people",
  currency_code: null,
  price_basis: null,
};

/** The national view, on the indicator page and the Environment hub. */
export async function DisasterSection({ title = "Disasters" }: { title?: string }) {
  const [np, all, provs] = await Promise.all([country(), places(), provinces()]);
  const own = np && (await disastersFor(np.place_id));
  if (!np || !own) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districts = all.filter((p) => p.place_type === "district");
  const [provinceRates, districtRates, shapes] = await Promise.all([
    ratesOf(provs).then(highestFirst),
    ratesOf(districts).then(highestFirst),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districts, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const { total } = own;
  const top = districtRates[0];
  return (
    <Section
      id="disasters"
      title={title}
      sub={`Between ${span(own)}, ${people(total.deaths, "killed")} in disasters recorded in Nepal, ${formatNumber(total.injuries)} were injured, and ${formatNumber(total.houses)} houses were recorded as destroyed.`}
    >
      <div className="grid gap-16">
        <div className={PAIR}>
          <YearFrame d={own} name="Nepal" />
          <KindFrame d={own} name="Nepal" measure="deaths" />
        </div>
        {shapes && (
          <div>
            <h3 className="cf-title">Deaths a year per 100,000 people, by district</h3>
            <p className="cf-finding">
              Highest in {top.place.name_en}, {top.rate.toFixed(1)}, where{" "}
              {formatNumber(top.d.total.deaths)} people were killed between {span(own)}.
              Where few people live, one disaster can set the rate.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "disaster_death_rate",
                  label: "Deaths a year per 100,000 people",
                  unit: PER_100K,
                  values: Object.fromEntries(
                    districtRates.map((r) => [r.place.place_id, r.rate]),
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
              source={`${SOURCE} · ${own.label}, over the 2021 census population`}
              styles={{ disaster_death_rate: { accent: readerBlue, ramp: fiveShades } }}
            />
          </div>
        )}
        <div className={PAIR}>
          <RateFrame
            title="Deaths a year per 100,000 people, by province"
            finding={`Highest in ${provinceRates[0].place.name_en}, ${provinceRates[0].rate.toFixed(1)}, and lowest in ${provinceRates.at(-1)!.place.name_en}, ${provinceRates.at(-1)!.rate.toFixed(1)}.`}
            rows={provinceRates}
            byId={byId}
            noun="provinces of Nepal"
          />
          <KindFrame d={own} name="Nepal" measure="incidents" />
        </div>
      </div>
    </Section>
  );
}
