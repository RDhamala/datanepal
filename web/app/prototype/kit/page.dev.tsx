import type { Metadata } from "next";
import {
  comparisonFor,
  compositionFor,
  country,
  districtsOf,
  localUnitMapFor,
  localUnitsOf,
  metricMapFor,
  placeProfile,
  places,
  provinces,
  type Place,
  type ProfileMetric,
} from "@/lib/data";
import { TYPE_LABEL } from "@/lib/editorial";
import { parseGeometry, projector, toPath } from "@/lib/geo";
import { formatWithUnit } from "@/lib/format";
import type { Unit } from "@/lib/types";
import { prototypeRobots } from "@/components/design-reset/shared";
import { ROLE } from "@/components/editorial/system";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { IndicatorRow, QuickStat, QuickStatRow } from "@/components/kit/Stats";
import { PlaceHeader } from "@/components/kit/PlaceHeader";
import { RankList } from "@/components/kit/RankList";
import { ordinal } from "@/components/kit/ordinal";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { Waffle } from "@/components/prototype/Waffle";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";

/*
  Phase 0 kit, December 2026. Dev-only (page.dev.tsx).

  The shared parts every page will be rebuilt from, assembled as the place
  page for one real local government so they are judged on real data and in
  the order a reader meets them. Nothing here is a live route.
*/

export const metadata: Metadata = {
  title: "Prototype · Component kit",
  robots: prototypeRobots,
};

const LOCAL = [
  "metropolitan",
  "sub_metropolitan",
  "municipality",
  "rural_municipality",
];
const topic = (slug: string) => `var(--color-topic-${slug})`;
const RAMP = (slug?: string) =>
  [1, 2, 3, 4, 5].map((i) =>
    slug ? `var(--color-seq-${slug}-${i})` : `var(--color-seq-${i})`,
  );

/** People per household has no unit row of its own: it is a derived ratio. */
const PER_HOUSEHOLD: Unit = {
  unit_id: "persons_per_household",
  unit_kind: "ratio",
  symbol: null,
  name_en: "people per household",
  currency_code: null,
  price_basis: null,
};

const census = (m?: { period: number; status: string }) =>
  m ? `${m.period} ${m.status === "actual" ? "census" : m.status}` : "";

export default async function Kit() {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const place = all.find(
    (p) => p.slug === "nilkhantha" && LOCAL.includes(p.place_type),
  )!;
  const district = byId.get(place.parent_place_id!)!;
  const province = byId.get(district.parent_place_id!)!;
  const np = (await country())!;

  const href = (p: Place): string => {
    if (p.place_type === "country") return "/np/";
    if (p.place_type === "province") return `/np/${p.slug}/`;
    const parent = byId.get(p.parent_place_id!)!;
    return `${href(parent)}${p.slug}/`;
  };

  const [provs, dists, locals, allDistricts] = await Promise.all([
    provinces(),
    districtsOf(province.place_id),
    localUnitsOf(district.place_id),
    Promise.resolve(all.filter((p) => p.place_type === "district")),
  ]);

  const metricsOf = async (p: Place) =>
    new Map(
      (await placeProfile(p)).flatMap((t) => t.metrics).map((m) => [m.indicatorId, m]),
    );
  const [mine, dm, pm, nm] = await Promise.all(
    [place, district, province, np].map(metricsOf),
  );

  /* Every local government's value, for the dot strips and ranks. */
  const peersOf = async (indicatorId: string) => {
    const parts = await Promise.all(LOCAL.map((t) => comparisonFor(indicatorId, t)));
    return new Map(
      parts.flatMap((p) => p.rows).map((r) => [r.place.place_id, r.value]),
    );
  };
  const [popPeers, hhPeers, litPeers] = await Promise.all([
    peersOf("population"),
    peersOf("households"),
    peersOf("literacy_rate"),
  ]);
  const sizePeers = new Map<string, number>();
  for (const [id, pop] of popPeers) {
    const hh = hhPeers.get(id);
    if (hh) sizePeers.set(id, pop / hh);
  }
  const pointsOf = (m: Map<string, number>) =>
    [...m].map(([id, value]) => ({ id, name: byId.get(id)?.name_en ?? id, value }));
  const withinDistrict = (m: Map<string, number>) => {
    const ids = new Set(locals.map((l) => l.place_id));
    const sorted = [...m].filter(([id]) => ids.has(id)).sort((a, b) => b[1] - a[1]);
    return {
      rank: sorted.findIndex(([id]) => id === place.place_id) + 1,
      of: sorted.length,
      parent: district.name_en,
    };
  };

  const pop = mine.get("population");
  const hh = mine.get("households");
  const lit = mine.get("literacy_rate");
  const size = pop && hh ? pop.value / hh.value : undefined;
  const sizeOf = (m: Map<string, ProfileMetric>) => {
    const a = m.get("population");
    const b = m.get("households");
    return a && b && a.period === b.period ? a.value / b.value : undefined;
  };

  /* Locator: the district's local governments, this one filled. */
  const shapes = await localUnitMapFor(district.place_id);
  const rings = shapes.units.map((u) => parseGeometry(u.geometryGeoJson));
  const proj = projector(rings, { maxWidth: 220, maxHeight: 200 });
  const locator = {
    width: proj.width,
    height: proj.height,
    label: `Map of ${district.name_en} district with ${place.name_en} highlighted`,
    shapes: shapes.units.map((u, i) => ({
      id: u.placeId,
      d: toPath(rings[i], proj.project),
      current: u.placeId === place.place_id,
    })),
  };

  /* Literacy by sex: this place against its lineage. */
  const sexOf = (m: Map<string, ProfileMetric>, sex: string) =>
    m.get("literacy_rate")?.bySex.find((b) => b.sex === sex)?.value;
  const gapRows = (
    [
      [place.name_en, mine],
      [district.name_en, dm],
      [province.name_en, pm],
      ["Nepal", nm],
    ] as const
  )
    .map(([name, m]) => ({ name, women: sexOf(m, "female"), men: sexOf(m, "male") }))
    .filter(
      (r): r is { name: string; women: number; men: number } =>
        r.women !== undefined && r.men !== undefined,
    );
  const myGap = gapRows[0] ? gapRows[0].men - gapRows[0].women : null;
  const npGap = gapRows.find((r) => r.name === "Nepal");
  const gapFinding =
    myGap !== null && npGap
      ? `The gap between men and women is ${myGap.toFixed(1)} points, against ${(npGap.men - npGap.women).toFixed(1)} for Nepal`
      : undefined;

  const parts = await compositionFor(place, "population_5plus", "literacy_status");
  const canWrite = parts?.slices.find(
    (s) => /write/i.test(s.label) && !/cannot/i.test(s.label),
  );
  const in100 =
    canWrite && parts ? Math.round((canWrite.value / parts.total) * 100) : null;

  /* District map: every district, three measures. */
  const map = await metricMapFor(
    allDistricts,
    ["population", "households", "literacy_rate"],
    {
      maxWidth: 840,
      maxHeight: 560,
    },
  );
  const districtRows = allDistricts.map((d) => ({
    placeId: d.place_id,
    name: d.name_en,
    nameNe: d.name_ne,
    href: href(d),
  }));
  const litDistricts = map?.metrics.find((m) => m.id === "literacy_rate");
  const topDistrict = litDistricts
    ? Object.entries(litDistricts.values).sort((a, b) => b[1] - a[1])[0]
    : undefined;

  const levels = [
    {
      label: "Province",
      current: href(province),
      options: provs.map((p) => ({ name: p.name_en, href: href(p) })),
    },
    {
      label: "District",
      current: href(district),
      options: dists.map((d) => ({ name: d.name_en, href: href(d) })),
    },
    {
      label: "Local government",
      current: href(place),
      options: locals.map((l) => ({ name: l.name_en, href: href(l) })),
    },
  ];

  const litWithin = withinDistrict(litPeers);

  return (
    <div>
      <p className="text-ink-faint mb-6 text-[12px]">
        Phase 0 component kit · dev only · real data for {place.name_en}
      </p>

      <PlaceHeader
        name={place.name_en}
        nameNe={place.name_ne}
        typeLabel={`${TYPE_LABEL[place.place_type]} in ${district.name_en} district, ${province.name_en} province`}
        crumbs={[
          { name: "Nepal", href: "/np/" },
          { name: province.name_en, href: href(province) },
          { name: district.name_en, href: href(district) },
        ]}
        levels={levels}
        sections={[
          { id: "overview", label: "Overview" },
          { id: "measures", label: "Among all local governments" },
          { id: "literacy", label: "Literacy" },
          { id: "district", label: `${district.name_en} district` },
          { id: "map", label: "Districts map" },
        ]}
        locator={locator}
        compareHref="/compare/"
      />

      <div className="space-y-20">
        {/* -------------------------------------------------- quick stats */}
        <section id="overview" className="scroll-mt-32">
          <QuickStatRow>
            {pop && (
              <QuickStat
                label="Population"
                value={pop.value}
                unit={pop.unit}
                when={census(pop)}
                accent={topic("population")}
              />
            )}
            {hh && (
              <QuickStat
                label="Households"
                value={hh.value}
                unit={hh.unit}
                when={census(hh)}
                accent={topic("population")}
              />
            )}
            {size !== undefined && (
              <QuickStat
                label="People per household"
                value={size}
                unit={PER_HOUSEHOLD}
                when={census(pop)}
                accent={topic("population")}
                compare={[
                  { label: district.name_en, value: sizeOf(dm) },
                  { label: "Nepal", value: sizeOf(nm) },
                ].filter(
                  (c): c is { label: string; value: number } => c.value !== undefined,
                )}
              />
            )}
            {lit && (
              <QuickStat
                label="Can read and write"
                value={lit.value}
                unit={lit.unit}
                when={`${census(lit)}, aged 5 and over`}
                accent={topic("education")}
                compare={[
                  { label: district.name_en, value: dm.get("literacy_rate")?.value },
                  { label: province.name_en, value: pm.get("literacy_rate")?.value },
                  { label: "Nepal", value: nm.get("literacy_rate")?.value },
                ].filter(
                  (c): c is { label: string; value: number } => c.value !== undefined,
                )}
              />
            )}
          </QuickStatRow>
        </section>

        {/* ----------------------------------------------- indicator rows */}
        <section id="measures" className="scroll-mt-32">
          <SectionHead
            title={`${place.name_en} among Nepal's 753 local governments`}
            sub="Each dot is one local government. Hover or tap a dot to see which."
          />
          {pop && (
            <IndicatorRow
              name="Population"
              when={census(pop)}
              value={pop.value}
              unit={pop.unit}
              points={pointsOf(popPeers)}
              focusId={place.place_id}
              marks={[]}
              accent={topic("population")}
              noun="local governments"
              scale="log"
              within={withinDistrict(popPeers)}
            />
          )}
          {size !== undefined && (
            <IndicatorRow
              name="People per household"
              when={census(pop)}
              value={size}
              unit={PER_HOUSEHOLD}
              points={pointsOf(sizePeers)}
              focusId={place.place_id}
              marks={[
                { label: district.name_en, value: sizeOf(dm) },
                { label: "Nepal", value: sizeOf(nm) },
              ].filter(
                (c): c is { label: string; value: number } => c.value !== undefined,
              )}
              accent={topic("population")}
              noun="local governments"
              within={withinDistrict(sizePeers)}
            />
          )}
          {lit && (
            <IndicatorRow
              name="Literacy rate"
              when={census(lit)}
              value={lit.value}
              unit={lit.unit}
              points={pointsOf(litPeers)}
              focusId={place.place_id}
              marks={[
                { label: district.name_en, value: dm.get("literacy_rate")?.value },
                { label: "Nepal", value: nm.get("literacy_rate")?.value },
              ].filter(
                (c): c is { label: string; value: number } => c.value !== undefined,
              )}
              accent={topic("education")}
              noun="local governments"
              within={litWithin}
            />
          )}
          <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
            Source: National Statistics Office, 2021 census · Census count. People per
            household is population divided by households, both from the census.
          </p>
        </section>

        {/* -------------------------------------------------- literacy */}
        <section id="literacy" className="scroll-mt-32">
          <SectionHead title="Literacy" />
          <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
            {gapRows.length > 1 && (
              <ChartFrame
                title="Literacy rate of women and men"
                finding={gapFinding}
                accent={topic("education")}
                source="National Statistics Office, 2021 census"
                status="Census count"
                about="Share of people aged 5 and over who can read and write. The gap is men minus women, in percentage points."
                csv={{
                  filename: `literacy-by-sex-${place.slug}`,
                  header: ["place", "women_pct", "men_pct"],
                  rows: gapRows.map((r) => [r.name, r.women, r.men]),
                }}
                table={
                  <KitTable
                    caption="Literacy rate of women and men"
                    columns={[
                      { label: "Place" },
                      { label: "Women", numeric: true },
                      { label: "Men", numeric: true },
                      { label: "Gap (points)", numeric: true },
                    ]}
                    highlight={place.name_en}
                    rows={gapRows.map((r) => ({
                      key: r.name,
                      cells: [
                        r.name,
                        `${r.women.toFixed(1)}%`,
                        `${r.men.toFixed(1)}%`,
                        (r.men - r.women).toFixed(1),
                      ],
                    }))}
                  />
                }
              >
                <Dumbbell
                  items={gapRows}
                  caption={`Literacy rate of women and men in ${place.name_en} and its district, province and Nepal, 2021 census`}
                />
              </ChartFrame>
            )}

            {parts && parts.slices.length > 0 && (
              <ChartFrame
                title="Literacy, out of every 100 people"
                finding={
                  in100 !== null
                    ? `${in100} in every 100 people can read and write`
                    : undefined
                }
                accent={topic("education")}
                source="National Statistics Office, 2021 census"
                status="Census count"
                csv={{
                  filename: `literacy-status-${place.slug}`,
                  header: ["status", "people"],
                  rows: parts.slices.map((s) => [s.label, s.value]),
                }}
                table={
                  <KitTable
                    caption="Literacy status of people aged 5 and over"
                    columns={[
                      { label: "Status" },
                      { label: "People", numeric: true },
                      { label: "Share", numeric: true },
                    ]}
                    rows={parts.slices.map((s) => ({
                      key: s.id,
                      cells: [
                        s.label,
                        s.value.toLocaleString("en-US"),
                        `${((s.value / parts.total) * 100).toFixed(1)}%`,
                      ],
                    }))}
                  />
                }
              >
                <Waffle
                  caption={`Literacy status of people aged 5 and over in ${place.name_en}, out of 100, 2021 census`}
                  parts={parts.slices.map((sl) => ({
                    id: sl.id,
                    label: sl.label,
                    value: sl.value,
                    color: /cannot/i.test(sl.label)
                      ? "var(--color-ink-faint)"
                      : /write/i.test(sl.label)
                        ? topic("education")
                        : /only/i.test(sl.label)
                          ? "var(--color-seq-education-2)"
                          : "var(--color-line)",
                  }))}
                />
              </ChartFrame>
            )}
          </div>
        </section>

        {/* ------------------------------------------ siblings in district */}
        <section id="district" className="scroll-mt-32">
          <SectionHead
            title={`Local governments in ${district.name_en}`}
            sub={`Ranked by literacy rate. ${place.name_en} is ${ordinal(litWithin.rank)} of ${litWithin.of}.`}
          />
          <div className="max-w-2xl">
            <RankList
              rows={locals
                .filter((l) => litPeers.has(l.place_id))
                .map((l) => ({
                  id: l.place_id,
                  name: l.name_en,
                  href: href(l),
                  value: litPeers.get(l.place_id)!,
                }))}
              focusId={place.place_id}
              unit={lit?.unit}
              accent={topic("education")}
              label={`Local governments in ${district.name_en} ranked by literacy rate`}
            />
          </div>
        </section>

        {/* ------------------------------------------------ district map */}
        {map && (
          <section id="map" className="scroll-mt-32">
            <SectionHead
              title="Nepal's 77 districts"
              sub={
                topDistrict
                  ? `${byId.get(topDistrict[0])?.name_en} has the highest literacy rate, ${formatWithUnit(topDistrict[1], litDistricts?.unit)}.`
                  : undefined
              }
            />
            <ProvinceExplorer
              features={map.features}
              metrics={map.metrics}
              rows={districtRows}
              width={map.width}
              height={map.height}
              noun="districts"
              bins="quantile"
              listHeight={520}
              styles={{
                population: {
                  accent: topic("population"),
                  ramp: RAMP(),
                  topic: "population",
                },
                households: {
                  accent: topic("population"),
                  ramp: RAMP(),
                  topic: "population",
                },
                literacy_rate: {
                  accent: topic("education"),
                  ramp: RAMP("education"),
                  topic: "education",
                },
              }}
            />
          </section>
        )}
      </div>
    </div>
  );
}

function SectionHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-6">
      <h2
        className="text-ink text-[clamp(1.5rem,1.3rem+0.8vw,1.875rem)] leading-tight font-semibold tracking-[-0.02em]"
        style={ROLE.section}
      >
        {title}
      </h2>
      {sub && <p className="text-ink-faint mt-1 text-[14px]">{sub}</p>}
    </div>
  );
}
