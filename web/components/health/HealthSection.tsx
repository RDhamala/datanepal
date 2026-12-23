import {
  childrenOf,
  country,
  healthFor,
  metricMapFor,
  numericAt,
  observations,
  places,
  provinces,
  type Health,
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
import "@/app/(en)/charts.css";

/*
  Registered health facilities, from the Ministry of Health's registry.

  Two things a bare count would get wrong. Private clinics are on the list only
  once they register, so public and private are always drawn apart and places
  are compared on public primary care alone. And a count follows population, so
  places are compared per 10,000 people of the 2021 census, with the count
  beside the rate.
*/

const SOURCE = "Ministry of Health, National Health Facility Registry";
const ABOUT =
  "Facilities on the government's health facility registry on the day it was read. Private clinics, laboratories and hospitals are listed only once they register, so their numbers are less complete than the public ones. About 1% of the list is marked closed or not working, and the public list does not say which. A facility is a place, not a measure of its staff, beds or quality.";
const RATE_ABOUT =
  "Public health posts, basic health centres, community and urban health units and primary health care centres on the registry, divided by the 2021 census population and multiplied by 10,000. Cities score low partly because their residents also use hospitals and private clinics, and remote places score high because few people live in them.";
const PER_10K: Unit = {
  unit_id: "per_10000_people",
  unit_kind: "ratio",
  symbol: null,
  name_en: "per 10,000 people",
  currency_code: null,
  price_basis: null,
};

const one = (v: number) => v.toFixed(1);
const plural = (n: number, a: string, b: string) =>
  `${formatNumber(n)} ${n === 1 ? a : b}`;

type Row = { place: Place; health: Health; people: number; rate: number };

async function rowsOf(list: Place[]): Promise<Row[]> {
  const obs = await observations();
  const rows = await Promise.all(
    list.map(async (place) => {
      const health = await healthFor(place.place_id);
      // The largest census figure for a place is its total, both sexes.
      const people = Math.max(
        0,
        ...numericAt(obs, place.place_id, "population").map((o) => o.value_numeric!),
      );
      return health && people
        ? { place, health, people, rate: (health.primaryCare / people) * 10_000 }
        : null;
    }),
  );
  return rows.filter((r): r is Row => r !== null);
}

const mostFirst = (rows: Row[]) => [...rows].sort((a, b) => b.rate - a.rate);
const nameOf = (p: Place) =>
  p.place_type === "district" ? `${p.name_en} District` : p.name_en;

/** Every type on the register, public and private drawn apart. */
function Types({ place, health }: { place: Place; health: Health }) {
  const shown = health.types.filter((t) => t.all > 0 || t.id === "hospital");
  const max = Math.max(1, ...shown.map((t) => t.all));
  const none = health.types.find((t) => t.id === "hospital")!.all === 0;
  return (
    <ChartFrame
      title={`Registered health facilities, ${health.label}`}
      finding={
        none
          ? `No hospital is registered in ${nameOf(place)}.`
          : health.government === health.all
            ? `All ${formatNumber(health.all)} are run by government.`
            : `${formatNumber(health.government)} of ${plural(health.all, "facility is", "facilities are")} run by government.`
      }
      accent={readerBlue}
      source={SOURCE}
      status="Registered facilities"
      about={ABOUT}
      table={
        <KitTable
          caption={`Registered health facilities in ${place.name_en} by type, ${health.label}`}
          columns={[
            { label: "Type" },
            { label: "Public", numeric: true },
            { label: "Private", numeric: true },
            { label: "Total", numeric: true },
          ]}
          rows={[
            ...health.types.map((t) => ({
              key: t.id,
              cells: [
                t.name,
                formatNumber(t.government),
                formatNumber(t.other),
                formatNumber(t.all),
              ],
            })),
            {
              key: "all",
              cells: [
                "All",
                formatNumber(health.government),
                formatNumber(health.all - health.government),
                formatNumber(health.all),
              ],
            },
          ]}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-two-key">
          <i /> Public <i /> Private and non-government
        </p>
        <ul className="dn-parts dn-two">
          {shown.map((t) => (
            <li key={t.id}>
              <span>{t.name}</span>
              <small>{t.all > 0 && `${formatNumber(t.government)} public`}</small>
              <strong>{formatNumber(t.all)}</strong>
              <div aria-hidden="true">
                <b style={{ width: `${(100 * t.government) / max}%` }} />
                <b style={{ width: `${(100 * t.other) / max}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** Public primary care per 10,000 people, one bar a place. */
function Rates({
  title,
  finding,
  rows,
  nepal,
  byId,
  focusId,
}: {
  title: string;
  finding?: string;
  rows: Row[];
  nepal: Row;
  byId: Map<string, Place>;
  focusId?: string;
}) {
  const max = Math.max(nepal.rate, ...rows.map((r) => r.rate));
  const listed = [...rows, ...(rows.includes(nepal) ? [] : [nepal])];
  return (
    <ChartFrame
      title={title}
      finding={finding}
      accent={readerBlue}
      source={`${SOURCE}; National Statistics Office, 2021 census`}
      status="Calculated"
      about={RATE_ABOUT}
      table={
        <KitTable
          caption={title}
          minWidth="min-w-[26rem]"
          columns={[
            { label: "Place" },
            { label: "Facilities", numeric: true },
            { label: "People, 2021", numeric: true },
            { label: "Per 10,000", numeric: true },
          ]}
          rows={listed.map((r) => ({
            key: r.place.place_id,
            cells: [
              nameOf(r.place),
              formatNumber(r.health.primaryCare),
              formatNumber(r.people),
              one(r.rate),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <ul className="dn-parts">
          {listed.map((r) => (
            <li key={r.place.place_id}>
              <Link
                href={hrefOf(r.place, byId)}
                aria-current={r.place.place_id === focusId ? "page" : undefined}
              >
                {nameOf(r.place)}
              </Link>
              <small>{plural(r.health.primaryCare, "facility", "facilities")}</small>
              <strong>{one(r.rate)}</strong>
              <div aria-hidden="true">
                <b style={{ width: `${(100 * r.rate) / max}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** The place-page section. */
export async function PlaceHealth({
  place,
  ancestors,
}: {
  place: Place;
  ancestors: Place[];
}) {
  const [np, all] = await Promise.all([country(), places()]);
  if (!np) return null;
  const [[own], [nepal]] = await Promise.all([rowsOf([place]), rowsOf([np])]);
  if (!own || !nepal) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const local = LOCAL_TYPES.includes(place.place_type);
  const area = local ? ancestors[0] : place;
  const peers = mostFirst(
    await rowsOf(
      (await childrenOf(area.place_id)).filter((p) =>
        ["province", "district", ...LOCAL_TYPES].includes(p.place_type),
      ),
    ),
  );
  const { health } = own;
  const hospitals = health.types.find((t) => t.id === "hospital")!.government;

  return (
    <Section
      id="health"
      title="Health"
      preview={{
        text: `${plural(health.primaryCare, "public health post or basic health centre was", "public health posts and basic health centres were")} registered in ${health.label}, one for about every ${formatNumber(Number((own.people / health.primaryCare).toPrecision(2)))} people, and ${hospitals ? plural(hospitals, "public hospital", "public hospitals") : "no public hospital"}.`,
      }}
      link={{
        href: "/indicators/health-facilities/",
        label: "Health facilities across Nepal",
      }}
    >
      <Types place={place} health={health} />
      {peers.length > 0 && (
        <Rates
          title={`Public primary care facilities for every 10,000 people, ${nameOf(area)}`}
          finding={`${nameOf(place)} has ${one(own.rate)} for every 10,000 people${place.place_id === np.place_id ? "" : `, against ${one(nepal.rate)} across Nepal`}.`}
          rows={peers}
          nepal={nepal}
          byId={byId}
          focusId={place.place_id}
        />
      )}
    </Section>
  );
}

/** The national view: what is on the register, and how it is spread. */
export async function HealthFacilitiesSection({
  title = "Health facilities",
}: { title?: string } = {}) {
  const [np, all, provs] = await Promise.all([country(), places(), provinces()]);
  if (!np) return null;
  const districts = all.filter((p) => p.place_type === "district");
  const [[nepal], provinceRows, districtRows, shapes] = await Promise.all([
    rowsOf([np]),
    rowsOf(provs).then(mostFirst),
    rowsOf(districts).then(mostFirst),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districts, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  if (!nepal) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const [top, low] = [districtRows[0], districtRows.at(-1)!];

  return (
    <Section
      id="facilities"
      title={title}
      sub={`${formatNumber(nepal.health.all)} health facilities were on the government's registry in ${nepal.health.label}, ${formatNumber(nepal.health.primaryCare)} of them public health posts and basic health centres.`}
    >
      <div className="grid gap-16">
        <Types place={np} health={nepal.health} />
        <Rates
          title="Public primary care facilities for every 10,000 people, by province"
          finding={`${provinceRows[0].place.name_en} has the most for its population, ${one(provinceRows[0].rate)}, and ${provinceRows.at(-1)!.place.name_en} the fewest, ${one(provinceRows.at(-1)!.rate)}.`}
          rows={provinceRows}
          nepal={nepal}
          byId={byId}
        />
        {shapes && (
          <div>
            <h3 className="cf-title">
              Public primary care facilities for every 10,000 people, by district
            </h3>
            <p className="cf-finding">
              From {one(low.rate)} in {low.place.name_en} to {one(top.rate)} in{" "}
              {top.place.name_en}. Thinly settled mountain districts need more
              facilities for the same number of people, and city residents also use
              hospitals and private clinics.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "primary_care_per_10000",
                  label: "Public primary care facilities",
                  unit: PER_10K,
                  values: Object.fromEntries(
                    districtRows.map((r) => [
                      r.place.place_id,
                      Math.round(r.rate * 10) / 10,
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
              source={`${SOURCE}, ${nepal.health.label}; 2021 census population`}
              styles={{
                primary_care_per_10000: { accent: readerBlue, ramp: fiveShades },
              }}
            />
          </div>
        )}
      </div>
    </Section>
  );
}
