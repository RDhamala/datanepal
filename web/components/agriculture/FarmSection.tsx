import {
  childrenOf,
  country,
  metricMapFor,
  places,
  provinces,
  units,
  type Place,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { farmsFor, type Farms } from "@/lib/farms";
import { formatNumber } from "@/lib/format";
import { LOCAL_TYPES } from "@/lib/place";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import "@/app/(en)/charts.css";

/*
  Farm land, holdings and parcels from NSO's agriculture census 2021/22.

  Every figure is a sample estimate. Local governments carry NSO's own 95%
  limits and are drawn with them, never as a bare dot, in alphabetical order
  and never ranked: in nine of them the relative standard error is over 25%.
  Nepal, provinces and districts have no published margin, so they are drawn
  as dots alone, ordered by estimate. A district's land is the sum of its
  local estimates, whose median margin is 8.1%, and a sum's relative error is
  no larger than its parts'.
*/

const SOURCE = "National Statistics Office";
const DRY = "#94b5d5";
const ABOUT =
  "From NSO's National Sample Census of Agriculture, counted between April and June 2022. A holding is a farm run by one holder. Wet land holds water for paddy; dry land is the rest. Local figures come from a separate table and add up to their district only within rounding. The range is NSO's 95% interval.";

const ha = (v: number) => `${formatNumber(Math.round(v))} ha`;
const compact = (v: number) =>
  v >= 1e6 ? `${(v / 1e6).toFixed(2)} million` : formatNumber(Number(v.toPrecision(3)));
const nameOf = (p: Place) =>
  p.place_type === "district"
    ? `${p.name_en} District`
    : p.place_type === "province"
      ? `${p.name_en} Province`
      : p.name_en;
/** NSO's relative standard error, as printed. Never derived from the
 *  limits: rounded figures put places at 10.0% in the wrong band. */
const rse = (f: Farms) => {
  if (f.rse == null) throw new Error("Local farm land without NSO's margin");
  return f.rse;
};

type Row = { place: Place; farms: Farms };

export type FarmMeasure = "land" | "holdings" | "parcels";
const MEASURES: Record<
  FarmMeasure,
  {
    name: string;
    plural: string;
    of: (f: Farms) => number | null;
    text: (v: number) => string;
  }
> = {
  land: { name: "Farm land", plural: "farm land", of: (f) => f.land.value, text: ha },
  holdings: {
    name: "Farm holdings",
    plural: "holdings",
    of: (f) => f.holdings,
    text: (v) => formatNumber(Math.round(v)),
  },
  parcels: {
    name: "Farm parcels",
    plural: "parcels",
    of: (f) => f.parcels,
    text: (v) => formatNumber(Math.round(v)),
  },
};

/** Places with ranges in alphabetical order; places without, largest first. */
const ordered = (rows: Row[], m: FarmMeasure = "land") =>
  rows.some((r) => r.farms.ranged)
    ? [...rows].sort((a, b) => a.place.name_en.localeCompare(b.place.name_en))
    : [...rows].sort(
        (a, b) => (MEASURES[m].of(b.farms) ?? 0) - (MEASURES[m].of(a.farms) ?? 0),
      );

const rowsOf = async (list: Place[]): Promise<Row[]> =>
  (
    await Promise.all(
      list.map(async (place) => ({ place, farms: await farmsFor(place.place_id) })),
    )
  ).filter((r): r is Row => r.farms !== null);

/** One line per place: the estimate as a dot, NSO's range as a bar where it has one. */
function Ranges({
  rows: unsorted,
  byId,
  focusId,
  label,
  measure = "land",
}: {
  rows: Row[];
  byId: Map<string, Place>;
  focusId?: string;
  label: string;
  measure?: FarmMeasure;
}) {
  const m = MEASURES[measure];
  const rows = ordered(unsorted, measure);
  const ranged = measure === "land" && rows.some((r) => r.farms.ranged);
  const max =
    Math.max(...rows.map((r) => (ranged ? r.farms.land.high : (m.of(r.farms) ?? 0)))) ||
    1;
  const at = (v: number) => `${Math.round((v / max) * 1000) / 10}%`;
  // A list in alphabetical order is not a ranking, so it is not numbered.
  const List = ranged ? "ul" : "ol";
  return (
    <div className="dn-chart">
      {ranged && (
        <p className="dn-note">
          In alphabetical order. Dot: estimate. Bar: likely range.
        </p>
      )}
      <List className="dn-ranges" aria-label={label}>
        {rows.map(({ place, farms: f }) => (
          <li key={place.place_id}>
            <Link
              href={hrefOf(place, byId)}
              aria-current={place.place_id === focusId ? "page" : undefined}
            >
              {nameOf(place)}
            </Link>
            <span>
              <strong>{m.text(m.of(f) ?? 0)}</strong>
              {ranged && f.ranged && (
                <>
                  {" "}
                  <small>
                    {formatNumber(Math.round(f.land.low))}–
                    {formatNumber(Math.round(f.land.high))}
                  </small>
                </>
              )}
            </span>
            <span data-track aria-hidden="true">
              {ranged && f.ranged && (
                <i
                  style={{ left: at(f.land.low), width: at(f.land.high - f.land.low) }}
                />
              )}
              <b style={{ left: at(m.of(f) ?? 0) }} />
            </span>
          </li>
        ))}
      </List>
      <p className="dn-axis" aria-hidden="true">
        <span>0</span>
        <span>{m.text(max)}</span>
      </p>
    </div>
  );
}

function FarmTable({ rows, caption }: { rows: Row[]; caption: string }) {
  const ranged = rows.some((r) => r.farms.ranged);
  const counted = rows.some((r) => r.farms.holdings != null);
  const n = (v: number | null) => (v == null ? "—" : formatNumber(Math.round(v)));
  return (
    <KitTable
      caption={caption}
      minWidth={counted ? "min-w-[40rem]" : "min-w-[24rem]"}
      columns={[
        { label: "Place" },
        { label: "Farm land, ha", numeric: true },
        ...(ranged ? [{ label: "Likely range, ha", numeric: true }] : []),
        ...(counted
          ? [
              { label: "Wet land, ha", numeric: true },
              { label: "Dry land, ha", numeric: true },
              { label: "Holdings", numeric: true },
              { label: "Parcels", numeric: true },
            ]
          : []),
      ]}
      rows={ordered(rows).map(({ place, farms: f }) => ({
        key: place.place_id,
        cells: [
          nameOf(place),
          n(f.land.value),
          ...(ranged
            ? [f.ranged ? `${n(f.land.low)}–${n(f.land.high)}` : "Not published"]
            : []),
          ...(counted ? [n(f.wet), n(f.dry), n(f.holdings), n(f.parcels)] : []),
        ],
      }))}
    />
  );
}

/** Wet and dry land as two parts of one bar. */
function WetDry({ farms: f }: { farms: Farms }) {
  if (f.wet == null || f.dry == null) return null;
  const whole = f.wet + f.dry || 1;
  const parts = [
    { name: "Wet land", value: f.wet, color: readerBlue },
    { name: "Dry land", value: f.dry, color: DRY },
  ];
  return (
    <div className="dn-chart">
      <div className="dn-stack" aria-hidden="true">
        {parts.map((p) => (
          <i
            key={p.name}
            style={{ width: `${(100 * p.value) / whole}%`, background: p.color }}
          />
        ))}
      </div>
      <ul className="dn-parts" data-look="keys">
        {parts.map((p) => (
          <li key={p.name}>
            <span>
              <i style={{ background: p.color }} />
              {p.name}
            </span>
            <strong>{ha(p.value)}</strong>
            <small>{((100 * p.value) / whole).toFixed(1)}%</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

const wetShare = (f: Farms) =>
  f.wet != null && f.dry != null ? (100 * f.wet) / (f.wet + f.dry) : null;

/** The place-page section: this place's farm land among its neighbours. */
export async function PlaceFarms({
  place,
  ancestors,
}: {
  place: Place;
  ancestors: Place[];
}) {
  const [own, np, all] = await Promise.all([
    farmsFor(place.place_id),
    country(),
    places(),
  ]);
  if (!own || !np) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const isNepal = place.place_id === np.place_id;
  const local = LOCAL_TYPES.includes(place.place_type);
  const parent = local ? ancestors[0] : place;
  const peers = await rowsOf(
    (await childrenOf(parent.place_id)).filter((p) =>
      ["province", "district", ...LOCAL_TYPES].includes(p.place_type),
    ),
  );
  const noun = isNepal
    ? "Provinces"
    : place.place_type === "province"
      ? "Districts"
      : "Local governments";
  const where = isNepal ? "Nepal" : nameOf(parent);
  const wet = wetShare(own);

  const text = own.ranged
    ? `About ${ha(own.land.value)} of farm land in ${own.label}, likely between ${formatNumber(Math.round(own.land.low))} and ${ha(own.land.high)}.`
    : `About ${compact(own.land.value)} hectares of farm land in ${own.label}, run as ${compact(own.holdings ?? 0)} farm holdings in ${compact(own.parcels ?? 0)} parcels.`;

  const unsure = local && rse(own) > 0.25;
  // Ranged peers are not put in order: overlapping ranges may not differ.
  const largest = ordered(peers);
  const finding = unsure
    ? "This place's figure is uncertain: its range is wide."
    : peers.some((r) => r.farms.ranged)
      ? "Places whose ranges overlap may not really differ."
      : largest.length > 0
        ? `Most in ${largest[0].place.name_en}, least in ${largest.at(-1)!.place.name_en}.`
        : undefined;

  return (
    <Section
      id="farming"
      title="Farming"
      preview={{ text }}
      link={{
        href: "/indicators/agricultural-holding-area/",
        label: "Farm land across Nepal",
      }}
    >
      {wet != null && (
        <ChartFrame
          title={`Wet and dry farm land, ${own.label}`}
          finding={`${wet.toFixed(1)}% is wet land, suited to paddy.`}
          accent={readerBlue}
          source={SOURCE}
          status="Estimates"
          about={ABOUT}
          table={
            <FarmTable
              rows={[{ place, farms: own }]}
              caption={`Farm land in ${nameOf(place)}, ${own.label}`}
            />
          }
        >
          <WetDry farms={own} />
        </ChartFrame>
      )}
      {peers.length > 1 && (
        <ChartFrame
          title={`Farm land, ${noun.toLowerCase()} in ${where}, ${own.label}`}
          finding={finding}
          accent={readerBlue}
          source={SOURCE}
          status="Estimates"
          about={ABOUT}
          table={
            <FarmTable
              rows={peers}
              caption={`Farm land, ${noun.toLowerCase()} in ${where}, ${own.label}`}
            />
          }
        >
          <Ranges
            rows={peers}
            byId={byId}
            focusId={place.place_id}
            label={`Farm land, ${noun.toLowerCase()} in ${where}`}
          />
        </ChartFrame>
      )}
    </Section>
  );
}

/** Holdings or parcels for Nepal: provinces, then a district map. */
async function CountView({ measure }: { measure: "holdings" | "parcels" }) {
  const m = MEASURES[measure];
  const [np, all, provs, us] = await Promise.all([
    country(),
    places(),
    provinces(),
    units(),
  ]);
  const nepal = np && (await farmsFor(np.place_id));
  if (!np || !nepal) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districtPlaces = all.filter((p) => p.place_type === "district");
  const [provinceRows, districtRows, shapes] = await Promise.all([
    rowsOf(provs).then((r) => ordered(r, measure)),
    rowsOf(districtPlaces).then((r) => ordered(r, measure)),
    metricMapFor(districtPlaces, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const count = us.find((u) => u.unit_id === "count");
  const name = m.name.replace(/^Farm /, "farm ");
  return (
    <>
      <ChartFrame
        title={`${m.name} by province, ${nepal.label}`}
        finding={`Most in ${provinceRows[0].place.name_en}, fewest in ${provinceRows.at(-1)!.place.name_en}.`}
        accent={readerBlue}
        source={SOURCE}
        status="Estimates"
        about={ABOUT}
        table={
          <FarmTable
            rows={[{ place: np, farms: nepal }, ...provinceRows]}
            caption={`Farm holdings, parcels and land, Nepal and its provinces, ${nepal.label}`}
          />
        }
      >
        <Ranges
          rows={provinceRows}
          byId={byId}
          measure={measure}
          label={`${m.name} by province`}
        />
      </ChartFrame>

      {shapes && (
        <div>
          <h3 className="cf-title">
            {m.name} by district, {nepal.label}
          </h3>
          <p className="cf-finding">
            From {m.text(m.of(districtRows.at(-1)!.farms) ?? 0)} in{" "}
            {districtRows.at(-1)!.place.name_en} to{" "}
            {m.text(m.of(districtRows[0].farms) ?? 0)} in{" "}
            {districtRows[0].place.name_en}.
          </p>
          <ProvinceExplorer
            features={shapes.features}
            groups={shapes.groups}
            metrics={[
              {
                id: measure,
                label: m.name,
                unit: count,
                values: Object.fromEntries(
                  districtRows.map((r) => [r.place.place_id, m.of(r.farms) ?? 0]),
                ),
              },
            ]}
            rows={districtPlaces.map((d) => ({
              placeId: d.place_id,
              name: d.name_en,
              nameNe: d.name_ne,
              href: hrefOf(d, byId),
            }))}
            width={shapes.width}
            height={shapes.height}
            noun="districts"
            bins="quantile"
            ranking={false}
            source="National Statistics Office · Estimates"
            styles={{ [measure]: { accent: readerBlue, ramp: fiveShades } }}
          />
          <p className="dn-note">
            NSO publishes {name} down to districts, not for local governments.
          </p>
        </div>
      )}
    </>
  );
}

/** The national view: Nepal's land, provinces, a district map, and how sure
 *  the local figures are. An indicator page for holdings or parcels leads
 *  with its own measure instead. */
export async function FarmTopicSection({
  title = "Farm land",
  measure = "land",
}: { title?: string; measure?: FarmMeasure } = {}) {
  const [np, all, provs, us] = await Promise.all([
    country(),
    places(),
    provinces(),
    units(),
  ]);
  const nepal = np && (await farmsFor(np.place_id));
  if (!np || !nepal) return null;
  const sub = `An estimated ${compact(nepal.holdings ?? 0)} farm holdings ran ${compact(nepal.land.value)} hectares of land in ${nepal.label}, in ${compact(nepal.parcels ?? 0)} parcels.`;
  if (measure !== "land")
    return (
      <Section id="farming" title={title} sub={sub}>
        <div className="grid gap-16">
          <CountView measure={measure} />
        </div>
      </Section>
    );
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districtPlaces = all.filter((p) => p.place_type === "district");
  const [provinceRows, districtRows, localRows, shapes] = await Promise.all([
    rowsOf(provs).then((r) => ordered(r)),
    rowsOf(districtPlaces),
    rowsOf(all.filter((p) => LOCAL_TYPES.includes(p.place_type))),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districtPlaces, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const wetShares = districtRows
    .map((r) => ({ place: r.place, value: wetShare(r.farms) }))
    .filter((r): r is { place: Place; value: number } => r.value != null)
    .sort((a, b) => b.value - a.value);
  const bands = [
    ["Under 10%", localRows.filter((r) => rse(r.farms) < 0.1).length],
    [
      "10% to 25%",
      localRows.filter((r) => rse(r.farms) >= 0.1 && rse(r.farms) <= 0.25).length,
    ],
    ["Over 25%", localRows.filter((r) => rse(r.farms) > 0.25).length],
  ] as const;
  const percent = us.find((u) => u.unit_id === "percent");

  return (
    <Section id="farming" title={title} sub={sub}>
      <div className="grid gap-16">
        <ChartFrame
          title={`Wet and dry farm land, ${nepal.label}`}
          finding={`${wetShare(nepal)!.toFixed(1)}% of Nepal's farm land is wet land, suited to paddy.`}
          accent={readerBlue}
          source={SOURCE}
          status="Estimates"
          about={ABOUT}
          table={
            <FarmTable
              rows={[{ place: np, farms: nepal }, ...provinceRows]}
              caption={`Farm land, Nepal and its provinces, ${nepal.label}`}
            />
          }
        >
          <WetDry farms={nepal} />
        </ChartFrame>

        <ChartFrame
          title={`Farm land by province, ${nepal.label}`}
          finding={`Most in ${provinceRows[0].place.name_en}, least in ${provinceRows.at(-1)!.place.name_en}.`}
          accent={readerBlue}
          source={SOURCE}
          status="Estimates"
          about={ABOUT}
          table={
            <FarmTable
              rows={provinceRows}
              caption={`Farm land by province, ${nepal.label}`}
            />
          }
        >
          <Ranges rows={provinceRows} byId={byId} label="Farm land by province" />
        </ChartFrame>

        {shapes && wetShares.length > 0 && (
          <div>
            <h3 className="cf-title">
              Wet land as a share of farm land, by district, {nepal.label}
            </h3>
            <p className="cf-finding">
              From {wetShares.at(-1)!.value.toFixed(1)}% in{" "}
              {wetShares.at(-1)!.place.name_en} to {wetShares[0].value.toFixed(1)}% in{" "}
              {wetShares[0].place.name_en}.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "wet_land_share",
                  label: "Wet land, share of farm land",
                  unit: percent,
                  values: Object.fromEntries(
                    wetShares.map((r) => [r.place.place_id, r.value]),
                  ),
                },
              ]}
              rows={districtPlaces.map((d) => ({
                placeId: d.place_id,
                name: d.name_en,
                nameNe: d.name_ne,
                href: hrefOf(d, byId),
              }))}
              width={shapes.width}
              height={shapes.height}
              noun="districts"
              bins="quantile"
              ranking={false}
              source="National Statistics Office · Estimates"
              styles={{ wet_land_share: { accent: readerBlue, ramp: fiveShades } }}
            />
          </div>
        )}

        <ChartFrame
          title="How sure the local figures are"
          finding={`${formatNumber(bands[2][1])} of ${formatNumber(localRows.length)} local governments have a margin over 25%: use those with care.`}
          accent={readerBlue}
          source={SOURCE}
          status="Estimates"
          about={
            <>
              The margin is NSO&rsquo;s relative standard error for each local
              government&rsquo;s farm land. {ABOUT}
            </>
          }
        >
          <div className="dn-chart">
            {bands.map(([name, n]) => (
              <div className="dn-bar dn-bar-plain dn-bar-counts" key={name}>
                <span>{name}</span>
                <div aria-hidden="true">
                  <i style={{ width: `${(n / localRows.length) * 100}%` }} />
                </div>
                <strong>{formatNumber(n)}</strong>
              </div>
            ))}
            <p className="dn-note">
              <Link href="/places/">Find a local government</Link>
            </p>
          </div>
        </ChartFrame>
      </div>
    </Section>
  );
}
