import Link from "next/link";
import {
  childrenOf,
  formatNumber,
  indicatorSlug,
  places,
  provinces,
  type Place,
} from "@/lib/data";
import { TYPE_LABEL, TYPE_NAME, type EditorialPlace } from "@/lib/editorial";
import {
  householdSizeOf,
  literacyBySex,
  locatorFor,
  peerNoun,
  peersOf,
  rankAmong,
} from "@/lib/place";
import type { Unit } from "@/lib/types";
import { ROLE } from "@/components/editorial/system";
import { DataDisclosure, DataGrid } from "@/components/viz/DataDisclosure";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PlaceHeader } from "@/components/kit/PlaceHeader";
import { IndicatorRow, QuickStat } from "@/components/kit/Stats";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { Pyramid } from "@/components/prototype/Pyramid";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { SeatGrid } from "@/components/prototype/SeatGrid";
import { Waffle } from "@/components/prototype/Waffle";

/*
  One template for all 838 place pages, Phase 2 of
  docs/design/ui-plan-2026-12.md.

  Order: who this place is and where (header, locator, switcher), its headline
  figures with the parent and Nepal built in, then each census topic as rows
  that place it among every peer, then the places inside it or beside it, then
  sources. Levels differ in three ways and no more: Nepal has no ancestor to
  compare against, a local government has no children, and the noun for the
  level below changes.
*/

const topic = (slug: string) => `var(--color-topic-${slug})`;
const RAMP = (slug?: string) =>
  [1, 2, 3, 4, 5].map((i) =>
    slug ? `var(--color-seq-${slug}-${i})` : `var(--color-seq-${i})`,
  );

/** People per household is derived, so it has no unit row of its own. */
const PER_HOUSEHOLD: Unit = {
  unit_id: "persons_per_household",
  unit_kind: "ratio",
  symbol: null,
  name_en: "people per household",
  currency_code: null,
  price_basis: null,
};

const LOWER: Record<string, string> = {
  metropolitan: "metropolitan city",
  sub_metropolitan: "sub-metropolitan city",
  municipality: "municipality",
  rural_municipality: "rural municipality",
};

const known = <T,>(rows: (T | null | undefined | false)[]) =>
  rows.filter((r): r is T => r !== null && r !== undefined && r !== false);

export async function PlaceProfile({ data }: { data: EditorialPlace }) {
  const {
    place,
    parent,
    ancestors,
    population: pop,
    households,
    literacy,
    literacyBenchmarks,
    literacyBreakdown,
    areaSqKm,
    density,
    shareOfParent,
    children,
    siblings,
    nationalOnly,
    nationalTopics,
    distributions,
    sources,
  } = data;

  const isNepal = place.place_type === "country";
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const href = (p: Place): string =>
    p.place_type === "country"
      ? "/np/"
      : p.place_type === "province"
        ? `/np/${p.slug}/`
        : `${href(byId.get(p.parent_place_id!)!)}${p.slug}/`;
  const nepal = all.find((p) => p.place_type === "country");
  const grandparent = ancestors[1];

  /* ------------------------------------------------------- identity */

  const suffix =
    place.place_type === "province"
      ? " Province"
      : place.place_type === "district"
        ? " District"
        : "";
  const eyebrow = isNepal
    ? "Country"
    : place.place_type === "province"
      ? "Province"
      : place.place_type === "district"
        ? `District · ${parent?.name_en} Province`
        : `${TYPE_NAME[place.place_type] ?? "Local government"} · ${parent?.name_en} District`;
  const locatorSentence = isNepal
    ? `A federal democratic republic of ${children?.rows.length ?? 7} provinces, 77 districts and 753 local governments.`
    : place.place_type === "province"
      ? `One of Nepal’s seven provinces, made up of ${children?.rows.length ?? 0} districts.`
      : place.place_type === "district"
        ? `A district of ${parent?.name_en} Province, made up of ${children?.rows.length ?? 0} local governments.`
        : `A ${LOWER[place.place_type] ?? "local government"} in ${parent?.name_en} District, ${grandparent?.name_en} Province, one of ${siblings?.rows.length ?? 0} local governments there.`;

  /* Switcher: the current lineage, and the level below as a choice. */
  const lineage = [...ancestors].reverse().filter((a) => a.place_type !== "country");
  const chain = isNepal ? [] : [...lineage, place];
  const provs = await provinces();
  const levelNames = ["Province", "District", "Local government"];
  const levels = [];
  for (let i = 0; i < 3; i++) {
    const current = chain[i];
    const parentOf = i === 0 ? nepal : chain[i - 1];
    if (!current && !parentOf) break;
    if (!current && i > 0 && !chain[i - 1]) break;
    const options =
      i === 0
        ? provs
        : (await childrenOf(parentOf!.place_id)).filter(
            (p) => p.place_type !== "protected_area",
          );
    if (!options.length) break;
    levels.push({
      label: levelNames[i],
      current: current ? href(current) : "",
      options: options
        .map((o) => ({ name: o.name_en, href: href(o) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
    if (!current) break;
  }

  const locator = await locatorFor(place);

  /* ------------------------------------------------- peers and ranks */

  const t = place.place_type;
  const [popPeers, sizePeers, litPeers] = isNepal
    ? [new Map<string, number>(), new Map<string, number>(), new Map<string, number>()]
    : await Promise.all([
        peersOf("population", t),
        householdSizeOf(t),
        peersOf("literacy_rate", t),
      ]);
  const noun = peerNoun(t);
  const pointsOf = (m: Map<string, number>) =>
    [...m].map(([id, value]) => ({ id, name: byId.get(id)?.name_en ?? id, value }));
  const siblingIds = parent
    ? all.filter((p) => p.parent_place_id === parent.place_id).map((p) => p.place_id)
    : [];
  const within = (m: Map<string, number>) => {
    if (!parent || parent.place_type === "country") return undefined;
    const r = rankAmong(m, siblingIds, place.place_id);
    return r ? { ...r, parent: parent.name_en } : undefined;
  };

  const size = pop && households ? pop.total / households.value : undefined;
  const sizeAt = async (p: Place | undefined) =>
    p ? (await householdSizeOf(p.place_type)).get(p.place_id) : undefined;
  const [parentSize, nepalSize] = await Promise.all([
    parent && parent.place_type !== "country" ? sizeAt(parent) : undefined,
    sizeAt(nepal),
  ]);

  const nation = literacyBenchmarks.find((b) => b.label === "Nepal" && !b.isSelf);
  const parentLit = literacyBenchmarks.find(
    (b) => !b.isSelf && parent && b.label === parent.name_en,
  );
  const gap = literacy && nation ? literacy.value - nation.value : null;
  const gapText =
    gap === null
      ? null
      : Math.abs(gap) < 0.05
        ? "Matches the national figure"
        : `${Math.abs(gap).toFixed(1)} points ${gap > 0 ? "above the national figure" : "below the national figure"}`;

  /* Literacy of women and men: Nepal against its provinces; anywhere else,
     this place against each of its ancestors. */
  const sexRows = known(
    await Promise.all(
      (isNepal ? [place, ...provs] : [place, ...ancestors]).map(async (p) => {
        const s = await literacyBySex(p);
        return s.women !== undefined && s.men !== undefined
          ? { name: p.name_en, women: s.women, men: s.men }
          : null;
      }),
    ),
  );
  const mySex = sexRows[0];
  const sexFinding =
    mySex && mySex.men > mySex.women
      ? `${(mySex.men - mySex.women).toFixed(1)} points between men and women in ${place.name_en}${
          sexRows.find((r) => r.name === "Nepal" && r !== mySex)
            ? `, against ${(sexRows.find((r) => r.name === "Nepal")!.men - sexRows.find((r) => r.name === "Nepal")!.women).toFixed(1)} for Nepal`
            : ""
        }.`
      : undefined;

  const p5Total = literacyBreakdown.reduce((n, r) => n + r.all, 0);
  const canWrite = literacyBreakdown.find(
    (r) => /write/i.test(r.label) && !/cannot/i.test(r.label),
  );

  /* Age bands: their own reference period, often a projection. */
  const bandYear = pop ? (pop.bandPeriod ?? pop.period) : null;
  const bandIsProjection = pop?.bandPeriod != null && pop.bandPeriod !== pop.period;
  const bandTotal = pop ? pop.bands.reduce((s, b) => s + b.female + b.male, 0) : 0;
  const under15 = pop
    ? pop.bands
        .filter((b) => /^(0|5|10)-/.test(b.band))
        .reduce((s, b) => s + b.female + b.male, 0)
    : 0;

  const explorer = children ?? siblings;
  const sections = known([
    { id: "overview", label: "Overview" },
    pop && { id: "population", label: "Population" },
    literacy && { id: "education", label: "Education" },
    explorer?.map && {
      id: "places",
      label: children ? capital(children.noun) : "In context",
    },
    isNepal && nationalTopics.length > 0 && { id: "domains", label: "Every domain" },
    { id: "sources", label: "Sources" },
  ]);

  return (
    <div>
      <PlaceHeader
        name={`${place.name_en}${suffix}`}
        nameNe={place.name_ne}
        eyebrow={eyebrow}
        crumbs={[
          ...(isNepal ? [] : [{ name: "Nepal", href: "/np/" }]),
          ...lineage.map((a) => ({ name: a.name_en, href: href(a) })),
        ]}
        meta={
          <>
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>{locatorSentence}</span>
              <span className="bg-surface-sunken text-ink-faint rounded-[2px] px-1.5 py-0.5 font-mono text-[11px]">
                {place.ocha_pcode}
              </span>
            </p>
            {!place.name_ne && !isNepal && (
              <p className="text-ink-faint mt-1.5 text-[12px]">
                No Nepali name is published for this place.
              </p>
            )}
          </>
        }
        levels={levels}
        sections={sections}
        locator={locator ?? undefined}
        compareHref="/compare/"
      />

      <div className="space-y-20">
        {/* ------------------------------------------------- overview */}
        <section id="overview" className="scroll-mt-32">
          <h2 className="sr-only">Overview</h2>
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-4">
            {pop && (
              <QuickStat
                label="Population"
                value={pop.total}
                when={`${pop.period} ${pop.status === "actual" ? "census" : pop.status}`}
                accent={topic("population")}
                extra={
                  <div className="space-y-0.5">
                    {shareOfParent !== null && parent && (
                      <p className="text-ink-faint m-0">
                        <span className="text-ink-soft tabular">
                          {shareOfParent.toFixed(1)}%
                        </span>{" "}
                        of {parent.name_en}
                      </p>
                    )}
                    {pop.laterEstimate && (
                      <p className="text-ink-faint m-0">
                        <span className="text-ink-soft tabular">
                          {formatNumber(pop.laterEstimate.value)}
                        </span>{" "}
                        in the {pop.laterEstimate.period} projection
                      </p>
                    )}
                  </div>
                }
              />
            )}
            {households && (
              <QuickStat
                label="Households"
                value={households.value}
                when={`${households.period} census`}
                accent={topic("population")}
                extra={
                  size !== undefined && (
                    <p className="text-ink-faint m-0">
                      <span className="text-ink-soft tabular">{size.toFixed(2)}</span>{" "}
                      people per household
                    </p>
                  )
                }
              />
            )}
            {areaSqKm !== null && (
              <QuickStat
                label="Area"
                value={areaSqKm}
                text={`${formatNumber(Math.round(areaSqKm))} km²`}
                when="OCHA administrative boundary"
                accent={topic("environment")}
                extra={
                  density !== null && (
                    <p className="text-ink-faint m-0">
                      <span className="text-ink-soft tabular">
                        {density.toFixed(0)}
                      </span>{" "}
                      people per km²
                    </p>
                  )
                }
              />
            )}
            {literacy && (
              <QuickStat
                label="Literacy rate"
                value={literacy.value}
                unit={literacy.unit}
                when={`${literacy.period} census, aged 5 and over`}
                accent={topic("education")}
                compare={literacyBenchmarks
                  .filter((b) => !b.isSelf)
                  .map((b) => ({ label: b.label, value: b.value }))}
                extra={gapText && <p className="text-ink-soft m-0">{gapText}</p>}
              />
            )}
          </div>
        </section>

        {/* --------------------------------- Population & Demographics */}
        {pop && (
          <Section
            id="population"
            title="Population & Demographics"
            link={{ href: "/topics/population/", label: "Population nationally" }}
            sub={
              isNepal
                ? undefined
                : `Each dot is one of Nepal's ${popPeers.size} ${noun}. Hover or tap a dot to see which.`
            }
          >
            {!isNepal && popPeers.has(place.place_id) && (
              <div className="mb-14">
                <IndicatorRow
                  name="Population"
                  when={`${pop.period} census`}
                  value={pop.total}
                  points={pointsOf(popPeers)}
                  focusId={place.place_id}
                  marks={[]}
                  accent={topic("population")}
                  noun={noun}
                  scale={popPeers.size > 20 ? "log" : "linear"}
                  within={within(popPeers)}
                />
                {size !== undefined && sizePeers.has(place.place_id) && (
                  <IndicatorRow
                    name="People per household"
                    when={`${pop.period} census`}
                    value={size}
                    unit={PER_HOUSEHOLD}
                    points={pointsOf(sizePeers)}
                    focusId={place.place_id}
                    marks={known([
                      parentSize !== undefined &&
                        parent && { label: parent.name_en, value: parentSize },
                      nepalSize !== undefined && { label: "Nepal", value: nepalSize },
                    ])}
                    accent={topic("population")}
                    noun={noun}
                    within={within(sizePeers)}
                  />
                )}
                <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
                  Source: National Statistics Office, 2021 census · Census count. People
                  per household is population divided by households.
                </p>
              </div>
            )}

            {pop.bands.length > 0 && (
              <div className="max-w-3xl">
                <ChartFrame
                  title="Age and sex structure"
                  finding={
                    bandTotal
                      ? `${Math.round((under15 / bandTotal) * 100)} in every 100 people are under 15.`
                      : undefined
                  }
                  accent={topic("population")}
                  source={bandIsProjection ? "UNFPA" : "National Statistics Office"}
                  status={
                    bandIsProjection ? `${bandYear} projection` : `${bandYear} census`
                  }
                  about={
                    bandIsProjection
                      ? `Five-year bands from UNFPA's ${bandYear} projection, a different reference period from the ${pop.period} census count above. UNFPA publishes age detail down to district level and no further.`
                      : "Five-year age bands."
                  }
                  csv={{
                    filename: `age-sex-${place.slug}`,
                    header: ["age_band", "women", "men"],
                    rows: pop.bands.map((b) => [b.band, b.female, b.male]),
                  }}
                  table={
                    <KitTable
                      caption={`${place.name_en} population by age and sex, ${bandYear}`}
                      columns={[
                        { label: "Age" },
                        { label: "Women", numeric: true },
                        { label: "Men", numeric: true },
                      ]}
                      rows={pop.bands.map((b) => ({
                        key: b.band,
                        cells: [b.band, formatNumber(b.female), formatNumber(b.male)],
                      }))}
                    />
                  }
                >
                  <Pyramid
                    bands={pop.bands}
                    caption={`${place.name_en} population by five-year age group and sex, ${bandYear}`}
                  />
                </ChartFrame>
              </div>
            )}
          </Section>
        )}

        {/* ------------------------------------------------- Education */}
        {literacy && (
          <Section
            id="education"
            title="Education"
            link={{
              href: `/indicators/${indicatorSlug("literacy_rate")}/`,
              label: "Literacy nationally",
            }}
          >
            {!isNepal && litPeers.has(place.place_id) && (
              <div className="mb-14">
                <IndicatorRow
                  name="Literacy rate"
                  when={`${literacy.period} census`}
                  value={literacy.value}
                  unit={literacy.unit}
                  points={pointsOf(litPeers)}
                  focusId={place.place_id}
                  marks={known([
                    parentLit &&
                      parent?.place_type !== "country" && {
                        label: parentLit.label,
                        value: parentLit.value,
                      },
                    nation && { label: "Nepal", value: nation.value },
                  ])}
                  accent={topic("education")}
                  noun={noun}
                  within={within(litPeers)}
                />
                <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
                  Source: National Statistics Office, 2021 census · Census count. Share
                  of people aged 5 and over who can read and write.
                </p>
              </div>
            )}

            <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
              {sexRows.length > 1 && (
                <ChartFrame
                  title={
                    isNepal
                      ? "Literacy of women and men, by province"
                      : "Literacy of women and men"
                  }
                  finding={sexFinding}
                  accent={topic("education")}
                  source="National Statistics Office"
                  status={`${literacy.period} census`}
                  about="Share of people aged 5 and over who can read and write. The gap is men minus women, in percentage points."
                  csv={{
                    filename: `literacy-by-sex-${place.slug}`,
                    header: ["place", "women_pct", "men_pct"],
                    rows: sexRows.map((r) => [r.name, r.women, r.men]),
                  }}
                  table={
                    <KitTable
                      caption={`Literacy of women and men, ${place.name_en}`}
                      columns={[
                        { label: "Place" },
                        { label: "Women", numeric: true },
                        { label: "Men", numeric: true },
                        { label: "Gap (points)", numeric: true },
                      ]}
                      highlight={place.name_en}
                      rows={sexRows.map((r) => ({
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
                    items={sexRows}
                    order={isNepal ? "gap" : "given"}
                    focus={place.name_en}
                    caption={`Literacy rate of women and men, ${place.name_en}, ${literacy.period} census`}
                  />
                </ChartFrame>
              )}

              {literacyBreakdown.length > 0 && (
                <ChartFrame
                  title="Literacy, out of every 100 people"
                  finding={
                    canWrite && p5Total
                      ? `${Math.round((canWrite.all / p5Total) * 100)} in every 100 people aged 5 and over can read and write.`
                      : undefined
                  }
                  accent={topic("education")}
                  source="National Statistics Office"
                  status={`${literacy.period} census`}
                  csv={{
                    filename: `literacy-status-${place.slug}`,
                    header: ["status", "all", "women", "men"],
                    rows: literacyBreakdown.map((r) => [
                      r.label,
                      r.all,
                      r.female,
                      r.male,
                    ]),
                  }}
                  table={
                    <KitTable
                      caption={`Population aged 5 and over by literacy status and sex, ${place.name_en}`}
                      columns={[
                        { label: "Literacy status" },
                        { label: "All", numeric: true },
                        { label: "Women", numeric: true },
                        { label: "Men", numeric: true },
                      ]}
                      rows={literacyBreakdown.map((r) => ({
                        key: r.label,
                        cells: [
                          r.label,
                          formatNumber(r.all),
                          formatNumber(r.female),
                          formatNumber(r.male),
                        ],
                      }))}
                    />
                  }
                >
                  <Waffle
                    caption={`Literacy status of people aged 5 and over in ${place.name_en}, out of 100, ${literacy.period} census`}
                    parts={literacyBreakdown.map((r) => ({
                      id: r.label,
                      label: r.label,
                      value: r.all,
                      color: /cannot/i.test(r.label)
                        ? "var(--color-ink-faint)"
                        : /write/i.test(r.label)
                          ? topic("education")
                          : /only/i.test(r.label)
                            ? "var(--color-seq-education-2)"
                            : "var(--color-line)",
                    }))}
                  />
                </ChartFrame>
              )}
            </div>
          </Section>
        )}

        {/* ------------------------------ the level below, or the peers */}
        {explorer && explorer.map && (
          <Section
            id="places"
            title={
              children
                ? children.noun === "local governments"
                  ? "Local governments"
                  : children.noun === "provinces"
                    ? "Provinces by population"
                    : children.noun === "districts"
                      ? "Districts by population"
                      : capital(children.noun)
                : "In context"
            }
            sub={
              children
                ? `${children.rows.length} ${children.noun}. By population, 2021 census.`
                : `Where ${place.name_en} sits among the ${siblings?.rows.length} local governments of ${parent?.name_en}. By population, 2021 census.`
            }
            link={{ href: "/places/", label: "All places" }}
          >
            <ProvinceExplorer
              features={explorer.map.features}
              metrics={explorer.map.metrics}
              rows={explorer.rows.map((r) => ({
                placeId: r.placeId,
                name: r.name,
                nameNe: r.nameNe,
                href: r.href,
              }))}
              width={explorer.map.width}
              height={explorer.map.height}
              noun={explorer.noun}
              bins={explorer.rows.length > 12 ? "quantile" : "linear"}
              listHeight={explorer.rows.length > 10 ? 520 : undefined}
              focusId={children ? undefined : place.place_id}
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
            <div className="mt-6">
              <DataDisclosure count={explorer.rows.length} noun={explorer.noun}>
                <DataGrid
                  caption={`${children ? place.name_en : parent?.name_en} by ${explorer.noun}, census`}
                  columns={[
                    "Place",
                    { label: "Type", numeric: false },
                    "Population",
                    "Households",
                    "Literacy",
                  ]}
                  rows={explorer.rows.map((r) => [
                    r.name,
                    (TYPE_LABEL[r.placeType] ?? r.placeType).toLowerCase(),
                    r.population !== null ? formatNumber(r.population) : "–",
                    r.households !== null ? formatNumber(r.households) : "–",
                    r.literacy !== null ? `${r.literacy.toFixed(1)}%` : "–",
                  ])}
                />
              </DataDisclosure>
            </div>
          </Section>
        )}

        {/* ---------------------------------- Nepal only: every domain */}
        {isNepal && nationalTopics.length > 0 && (
          <Section
            id="domains"
            title="Every domain"
            sub="Nepal is the only place with all ten. Below it, five census measures reach province, district and local government."
            link={{ href: "/indicators/", label: "Indicator index" }}
          >
            <div className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {nationalTopics.map((tp) => (
                <div key={tp.slug} className="border-line border-t pt-3">
                  <Link
                    href={`/topics/${tp.slug}/`}
                    className="text-ink flex items-center gap-2 text-[14px] font-semibold no-underline hover:underline"
                  >
                    <span
                      aria-hidden
                      className="h-3 w-[3px]"
                      style={{ background: topic(tp.slug) }}
                    />
                    {tp.name}
                  </Link>
                  <dl className="mt-2 space-y-1.5">
                    {tp.figures.map((f) => (
                      <div
                        key={f.label}
                        className="flex items-baseline justify-between gap-3"
                      >
                        <dt className="text-ink-faint min-w-0 text-[12px]">
                          {f.label}
                        </dt>
                        <dd className="text-ink tabular m-0 shrink-0 text-[13px]">
                          {f.value}
                          <span className="text-ink-faint ml-1.5 text-[11px]">
                            {f.period}
                          </span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>

            {distributions.length > 0 && (
              <div className="mt-16">
                <ChartFrame
                  title={`Elections: ${distributions[0].dimensionName.toLowerCase()} results, ${distributions[0].period}`}
                  finding={`${distributions[0].members[0].name} won ${distributions[0].members[0].value} of ${distributions[0].members.reduce((s, m) => s + m.value, 0)}.`}
                  accent={topic("elections")}
                  source="Election Commission Nepal"
                  status="Election result"
                  about="There is no national total here: these are seats won by each party, and their sum is the size of the house."
                  csv={{
                    filename: "election-results",
                    header: [distributions[0].dimensionName.toLowerCase(), "value"],
                    rows: distributions[0].members.map((m) => [m.name, m.value]),
                  }}
                  table={
                    <KitTable
                      caption="Election results"
                      columns={[
                        { label: distributions[0].dimensionName },
                        { label: "Value", numeric: true },
                      ]}
                      rows={distributions[0].members.map((m) => ({
                        key: m.memberId,
                        cells: [m.name, m.value],
                      }))}
                    />
                  }
                >
                  <SeatGrid
                    caption="Results by party"
                    color={topic("elections")}
                    parties={distributions[0].members.map((m) => ({
                      id: m.memberId,
                      name: m.name,
                      seats: m.value,
                    }))}
                  />
                </ChartFrame>
              </div>
            )}
          </Section>
        )}

        {/* -------------------------------------------------- sources */}
        <Section id="sources" title="Sources and coverage">
          <ul className="divide-line border-line m-0 list-none divide-y border-t p-0 text-[13px]">
            {sources.map((s) => (
              <li
                key={s.dataset_id}
                className="flex flex-wrap items-baseline gap-x-4 py-3"
              >
                <span className="text-ink">{s.title}</span>
                <span className="text-ink-faint text-[12px]">{s.publisher}</span>
                <span className="text-ink-faint tabular ml-auto text-[11px]">
                  {s.licence}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-ink-faint mt-5 max-w-[70ch] text-[12px] leading-relaxed">
            {isNepal ? (
              <>
                Five of {nationalOnly.length + 5} measures are published below the
                national level, all from the 2021 census.{" "}
                <Link href="/indicators/">All indicators and their coverage →</Link>
              </>
            ) : (
              <>
                Measures such as{" "}
                {namesInline(nationalOnly).map((i, n, a) => (
                  <span key={i.id}>
                    {n > 0 && (n === a.length - 1 ? `${i.sep}and ` : i.sep)}
                    <Link href={`/indicators/${indicatorSlug(i.id)}/`}>{i.name}</Link>
                  </span>
                ))}{" "}
                are published for Nepal as a whole and are not broken down to this level
                by their source, so they have no section here.{" "}
                <Link href="/indicators/">All indicators and their coverage →</Link>
              </>
            )}
          </p>
        </Section>
      </div>
    </div>
  );
}

function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A section opens on a heavy rule, with its heading, one line and one link. */
function Section({
  id,
  title,
  sub,
  link,
  children,
}: {
  id: string;
  title: string;
  sub?: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="border-ink scroll-mt-32 border-t-2 pt-4">
      <div className="mb-8 flex items-baseline justify-between gap-6">
        <div>
          <h2
            className="text-ink text-[clamp(1.5rem,1.25rem+0.8vw,1.9rem)] leading-tight font-semibold tracking-[-0.015em]"
            style={ROLE.section}
          >
            {title}
          </h2>
          {sub && <p className="text-ink-soft mt-1 text-[14px]">{sub}</p>}
        </div>
        {link && (
          <Link
            href={link.href}
            className="shrink-0 text-[13px] no-underline hover:underline"
          >
            {link.label} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/**
 * Three measure names, ready to read inside a sentence.
 *
 * Some indicator names carry a comma of their own ("Inflation, consumer
 * prices"), so prefer names without one and fall back to the serial semicolon.
 * The names are the publisher's and are not rewritten to tidy the sentence.
 */
function namesInline(
  inds: { id: string; name: string }[],
  take = 3,
): { id: string; name: string; sep: string }[] {
  const picks = [...inds]
    .sort((a, b) => Number(a.name.includes(",")) - Number(b.name.includes(",")))
    .slice(0, take);
  const sep = picks.some((p) => p.name.includes(",")) ? "; " : ", ";
  return picks.map((p) => ({
    id: p.id,
    name: p.name.replace(/\.$/, "").toLowerCase(),
    sep,
  }));
}
