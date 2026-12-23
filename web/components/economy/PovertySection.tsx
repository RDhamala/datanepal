import {
  childrenOf,
  country,
  metricMapFor,
  places,
  povertyFor,
  provinces,
  units,
  type Estimate,
  type Place,
  type Poverty,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { LOCAL_TYPES } from "@/lib/place";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import "@/app/(en)/charts.css";

/*
  Poverty, as an estimate and the range it is likely to lie in (ADR-0017).

  Every rate here is drawn with its range, never as a bare dot or bar: in 232
  of 753 local governments the standard error is more than 30% of the rate.
  Rows are therefore not numbered as ranks, and a place is called higher or
  lower than Nepal only when the two ranges do not overlap.
*/

const SOURCE = "National Statistics Office";
const LINE =
  "People are counted as poor when their household consumes less than Rs 72,908 per person a year, the national poverty line for 2022/23.";
const METHOD =
  "Nepal and province rates come straight from the Nepal Living Standards Survey of 9,600 households. District and local government rates are modelled by NSO from that survey and the 2021 census, so they do not add up exactly to the rates above them. The range is the 95% interval: NSO's own for the survey rates, and worked out here from NSO's published error for the modelled ones.";

const pct = (v: number) => `${v.toFixed(1)}%`;
const whole = (v: number) => `${Math.round(v)}%`;
const rangeText = (e: Estimate) => `${whole(e.low)} to ${whole(e.high)}`;

export type PovertyRow = { place: Place; poverty: Poverty };

const rowsOf = async (list: Place[]): Promise<PovertyRow[]> =>
  (
    await Promise.all(
      list.map(async (place) => ({ place, poverty: await povertyFor(place.place_id) })),
    )
  ).filter((r): r is PovertyRow => r.poverty !== null);

const highestFirst = (rows: PovertyRow[]) =>
  [...rows].sort((a, b) => b.poverty.rate.value - a.poverty.rate.value);

/** Above or below Nepal only where the two ranges do not overlap. */
export function againstNepal(
  rate: Estimate,
  nepal: Estimate,
): "above" | "below" | "unclear" {
  if (rate.low > nepal.high) return "above";
  if (rate.high < nepal.low) return "below";
  return "unclear";
}

/** One line per place: the likely range as a bar, the estimate as a dot. */
function Ranges({
  rows,
  nepal,
  byId,
  focusId,
  label,
}: {
  rows: PovertyRow[];
  nepal: Estimate;
  byId: Map<string, Place>;
  focusId?: string;
  label: string;
}) {
  const top = Math.max(nepal.high, ...rows.map((r) => r.poverty.rate.high));
  const max = Math.min(100, Math.ceil(top / 10) * 10);
  const at = (v: number) => `${Math.round((v / max) * 1000) / 10}%`;
  return (
    <div className="dn-chart">
      <p className="dn-note">
        Dot: estimate. Bar: likely range. Dashed line: Nepal, {pct(nepal.value)}.
      </p>
      <ol className="dn-ranges" aria-label={label}>
        {rows.map(({ place, poverty: { rate } }) => (
          <li key={place.place_id}>
            <Link
              href={hrefOf(place, byId)}
              aria-current={place.place_id === focusId ? "page" : undefined}
            >
              {place.place_type === "district"
                ? `${place.name_en} District`
                : place.name_en}
            </Link>
            <span>
              <strong>{pct(rate.value)}</strong> <small>{rangeText(rate)}</small>
            </span>
            <span data-track aria-hidden="true">
              <i style={{ left: at(rate.low), width: at(rate.high - rate.low) }} />
              <em style={{ left: at(nepal.value) }} />
              <b style={{ left: at(rate.value) }} />
            </span>
          </li>
        ))}
      </ol>
      <p className="dn-axis" aria-hidden="true">
        <span>0%</span>
        <span>{max}%</span>
      </p>
    </div>
  );
}

function RangeTable({ rows, caption }: { rows: PovertyRow[]; caption: string }) {
  const counts = rows.some((r) => r.poverty.people);
  return (
    <KitTable
      caption={caption}
      minWidth="min-w-[30rem]"
      columns={[
        { label: "Place" },
        { label: "Estimate", numeric: true },
        { label: "Likely range", numeric: true },
        ...(counts ? [{ label: "People, estimate", numeric: true }] : []),
        { label: "Method" },
      ]}
      rows={rows.map(({ place, poverty: p }) => ({
        key: place.place_id,
        cells: [
          place.place_type === "district" ? `${place.name_en} District` : place.name_en,
          `${p.rate.value.toFixed(2)}%`,
          `${p.rate.low.toFixed(1)}–${p.rate.high.toFixed(1)}%`,
          ...(counts ? [p.people ? formatNumber(p.people.value) : "—"] : []),
          p.modelled ? "Modelled" : "Survey",
        ],
      }))}
    />
  );
}

const About = () => (
  <>
    {LINE} {METHOD}
  </>
);

/** The place-page section: this place against the areas it belongs to. */
export async function PlacePoverty({
  place,
  ancestors,
}: {
  place: Place;
  ancestors: Place[];
}) {
  const [own, np, all] = await Promise.all([
    povertyFor(place.place_id),
    country(),
    places(),
  ]);
  const nepal = np && (await povertyFor(np.place_id));
  if (!own || !nepal || !np) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const isNepal = place.place_id === np.place_id;
  const local = LOCAL_TYPES.includes(place.place_type);

  const lineage = await rowsOf([place, ...ancestors]);
  const parent = local ? ancestors[0] : place;
  const others = highestFirst(
    await rowsOf(
      (await childrenOf(parent.place_id)).filter((p) =>
        ["province", "district", ...LOCAL_TYPES].includes(p.place_type),
      ),
    ),
  );
  const noun = isNepal
    ? "Provinces"
    : place.place_type === "province"
      ? "Districts"
      : "Local governments";
  const where = isNepal
    ? "Nepal"
    : place.place_type === "province"
      ? `${place.name_en} Province`
      : `${parent.name_en} District`;

  const standing = againstNepal(own.rate, nepal.rate);
  const finding = isNepal
    ? undefined
    : standing === "unclear"
      ? `The likely range overlaps Nepal's, so ${place.name_en} is not clearly above or below the national rate.`
      : `Even allowing for the margin of error, ${place.name_en} is ${standing} Nepal's rate of ${pct(nepal.rate.value)}.`;
  const people = own.people
    ? `, about ${formatNumber(Number(own.people.value.toPrecision(2)))} people`
    : "";

  const peers = (
    <ChartFrame
      title={`${noun} in ${where}, ${own.label}`}
      accent={readerBlue}
      source={SOURCE}
      status="Estimates"
      finding="Where two ranges overlap, the difference between the places may not be real."
      about={<About />}
      table={
        <RangeTable
          rows={others}
          caption={`People below the poverty line, ${noun.toLowerCase()} in ${where}, ${own.label}`}
        />
      }
    >
      <Ranges
        rows={others}
        nepal={nepal.rate}
        byId={byId}
        focusId={place.place_id}
        label={`Poverty rate and likely range, ${noun.toLowerCase()} in ${where}`}
      />
    </ChartFrame>
  );

  return (
    <Section
      id="poverty"
      title="Poverty"
      preview={{
        text: `An estimated ${pct(own.rate.value)} of people were below the poverty line in ${own.label}${people}. The likely range is ${rangeText(own.rate)}.`,
      }}
      link={{ href: "/indicators/poverty-rate/", label: "Poverty across Nepal" }}
    >
      {!isNepal && (
        <ChartFrame
          title={`People below the poverty line, ${own.label}`}
          accent={readerBlue}
          source={SOURCE}
          status={own.modelled ? "Modelled estimate" : "Survey estimate"}
          finding={finding}
          about={<About />}
          table={
            <RangeTable
              rows={lineage}
              caption={`People below the poverty line, ${place.name_en} and the areas it belongs to, ${own.label}`}
            />
          }
        >
          <Ranges
            rows={lineage}
            nepal={nepal.rate}
            byId={byId}
            focusId={place.place_id}
            label={`Poverty rate and likely range, ${place.name_en} and the areas it belongs to`}
          />
        </ChartFrame>
      )}
      {others.length > 0 && peers}
    </Section>
  );
}

/** The national view: provinces, a district map, and how much is certain. */
export async function PovertySection({ title = "Poverty" }: { title?: string } = {}) {
  const [np, all, provs, us] = await Promise.all([
    country(),
    places(),
    provinces(),
    units(),
  ]);
  const nepal = np && (await povertyFor(np.place_id));
  if (!nepal || !np) return null;
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districtPlaces = all.filter((p) => p.place_type === "district");
  const [provinceRows, districtRows, localRows, shapes] = await Promise.all([
    rowsOf(provs).then(highestFirst),
    rowsOf(districtPlaces).then(highestFirst),
    rowsOf(all.filter((p) => LOCAL_TYPES.includes(p.place_type))),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districtPlaces, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const tally = { above: 0, below: 0, unclear: 0 };
  for (const r of localRows) tally[againstNepal(r.poverty.rate, nepal.rate)] += 1;
  const high = districtRows[0];
  const low = districtRows.at(-1)!;

  return (
    <Section
      id="poverty"
      title={title}
      sub={`An estimated ${pct(nepal.rate.value)} of people in Nepal were below the poverty line in ${nepal.label}. The likely range is ${rangeText(nepal.rate)}.`}
    >
      <div className="grid gap-16">
        <ChartFrame
          title={`Poverty by province, ${nepal.label}`}
          finding={`${provinceRows[0].place.name_en} has the highest estimate, ${pct(provinceRows[0].poverty.rate.value)}, and ${provinceRows.at(-1)!.place.name_en} the lowest, ${pct(provinceRows.at(-1)!.poverty.rate.value)}.`}
          accent={readerBlue}
          source={SOURCE}
          status="Survey estimates"
          about={<About />}
          table={
            <RangeTable
              rows={[{ place: np, poverty: nepal }, ...provinceRows]}
              caption={`People below the poverty line, Nepal and its provinces, ${nepal.label}`}
            />
          }
        >
          <Ranges
            rows={provinceRows}
            nepal={nepal.rate}
            byId={byId}
            label="Poverty rate and likely range by province"
          />
        </ChartFrame>

        {shapes && (
          <div>
            <h3 className="cf-title">Poverty by district, {nepal.label}</h3>
            <p className="cf-finding">
              Modelled estimates, from {pct(low.poverty.rate.value)} in{" "}
              {low.place.name_en} to {pct(high.poverty.rate.value)} in{" "}
              {high.place.name_en}. Neighbouring shades can overlap once the margin of
              error is counted.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "poverty_rate",
                  label: "People below the poverty line",
                  unit: us.find((u) => u.unit_id === "percent"),
                  values: Object.fromEntries(
                    districtRows.map((r) => [r.place.place_id, r.poverty.rate.value]),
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
              source="National Statistics Office · Modelled estimates"
              styles={{ poverty_rate: { accent: readerBlue, ramp: fiveShades } }}
            />
          </div>
        )}

        <ChartFrame
          title={`Local governments against Nepal's rate, ${nepal.label}`}
          finding={`${formatNumber(tally.unclear)} of ${formatNumber(localRows.length)} local governments cannot be told apart from the national rate.`}
          accent={readerBlue}
          source={SOURCE}
          status="Modelled estimates"
          about={
            <>
              A local government counts as above or below only when its likely range
              does not overlap Nepal&rsquo;s. <About />
            </>
          }
        >
          <div className="dn-chart">
            {(
              [
                ["Clearly above", tally.above],
                ["Not clearly different", tally.unclear],
                ["Clearly below", tally.below],
              ] as const
            ).map(([name, n]) => (
              <div className="dn-bar dn-bar-plain" key={name}>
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

        <ChartFrame
          title={`Every district, ${nepal.label}`}
          accent={readerBlue}
          source={SOURCE}
          status="Modelled estimates"
          about={<About />}
          table={
            <RangeTable
              rows={districtRows}
              caption={`People below the poverty line by district, ${nepal.label}`}
            />
          }
        >
          <details className="dn-ranges-wide">
            <summary className="profile-summary">
              View all {districtRows.length} districts
            </summary>
            <Ranges
              rows={districtRows}
              nepal={nepal.rate}
              byId={byId}
              label="Poverty rate and likely range by district"
            />
          </details>
        </ChartFrame>
      </div>
    </Section>
  );
}
