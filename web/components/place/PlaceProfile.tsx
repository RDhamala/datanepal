import { INLINE_MAX, levelOf, stripSource, type StripMeasure } from "@/lib/strips";
import { licenceText } from "@/lib/licence";
import { exportLevelOf, getDataFor } from "@/lib/exports";
import { ResidenceNote } from "@/components/place/ResidenceNote";
import Link from "next/link";
import {
  childrenOf,
  formatNumber,
  indicatorSlug,
  places,
  provinces,
  type Place,
  onSpine,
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
import { DataDisclosure, DataGrid } from "@/components/viz/DataDisclosure";
import { Section } from "@/components/kit/Section";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { PlaceHeader } from "@/components/kit/PlaceHeader";
import { IndicatorRow } from "@/components/kit/Stats";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { Pyramid } from "@/components/prototype/Pyramid";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { SeatGrid } from "@/components/prototype/SeatGrid";
import { Waffle } from "@/components/prototype/Waffle";
import {
  AbroadSection,
  AttainmentFrame,
  DisabilityFrame,
  HouseholdsSection,
  WorkSection,
} from "./CensusSections";
import { BudgetSection } from "./BudgetSection";
import { EconomySection } from "./EconomySection";
import { budgetFor, gdpFor } from "@/lib/data";
import { phrase } from "@/lib/phrases";
import { numbers } from "@/lib/numbers";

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
  const N = numbers;
  const nm = (p: Place) => p.name_en;
  const {
    place,
    parent,
    ancestors,
    population: pop,
    households,
    literacy,
    literacyBenchmarks,
    literacyBreakdown,
    amenities,
    householdSize,
    facilities,
    absentAbroad,
    absentByCountry,
    absentByReason,
    educationLevels,
    economicActivity,
    disability,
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
  /** A chart's selection in the catalogue, at this place's level. */
  const exportLevel = exportLevelOf(place.place_type);
  const placeData = (indicatorId: string, breakdown = false) =>
    exportLevel ? getDataFor(indicatorId, exportLevel, { breakdown }) : null;
  const hasBudget = (await budgetFor(place.place_id)) != null;
  // Provinces only: NSO publishes provincial GDP for Nepal and the seven
  // provinces, and Nepal's page covers the economy in its national topics.
  const hasGdp =
    place.place_type === "province" && (await gdpFor(place.place_id)) != null;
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

  /*
    An ancestor's name, qualified by its type when it collides with this
    place's own. Fourteen local units are named after their district, and on
    those pages a bare "Kathmandu" benchmark or dumbbell row reads as the
    city when it is in fact the district. Nepali names carry their type word
    already (काठमाडौं जिल्ला), so this only ever fires on the English edition.
  */
  const TYPE_KEY = {
    country: "Country",
    province: "Province",
    district: "District",
  } as const;
  const nmq = (p: Place) => {
    const n = nm(p);
    const word = TYPE_KEY[p.place_type as keyof typeof TYPE_KEY];
    return word && p.place_id !== place.place_id && n === nm(place)
      ? `${n} ${word}`
      : n;
  };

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
      i === 0 ? provs : (await childrenOf(parentOf!.place_id)).filter(onSpine);
    if (!options.length) break;
    levels.push({
      label: levelNames[i],
      current: current ? href(current) : "",
      options: options
        .map((o) => ({ name: nm(o), href: href(o) }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined)),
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
    [...m].map(([id, value]) => {
      const p = byId.get(id);
      return { id, name: p ? nm(p) : id, value };
    });
  /* Seven provinces ride inline; 77 districts and 753 local governments are
     the same on every page at that level, so they load from one shared file. */
  const level = levelOf(t);
  const peersFor = (m: Map<string, number>, measure: StripMeasure) =>
    level && m.size > INLINE_MAX
      ? {
          source: stripSource(m, measure, level, {
            id: place.place_id,
            name: nm(place),
          }),
        }
      : { points: pointsOf(m) };
  const siblingIds = parent
    ? all
        .filter((p) => onSpine(p) && p.parent_place_id === parent.place_id)
        .map((p) => p.place_id)
    : [];
  const within = (m: Map<string, number>) => {
    if (!parent || parent.place_type === "country") return undefined;
    const r = rankAmong(m, siblingIds, place.place_id);
    return r ? { ...r, parent: nm(parent) } : undefined;
  };

  const size = pop && households ? pop.total / households.value : undefined;
  const sizeAt = async (p: Place | undefined) =>
    p ? (await householdSizeOf(p.place_type)).get(p.place_id) : undefined;
  const [parentSize, nepalSize] = await Promise.all([
    parent && parent.place_type !== "country" ? sizeAt(parent) : undefined,
    sizeAt(nepal),
  ]);

  const nation = literacyBenchmarks.find(
    (b) => b.placeId === nepal?.place_id && !b.isSelf,
  );
  const parentLit = literacyBenchmarks.find(
    (b) => !b.isSelf && parent && b.placeId === parent.place_id,
  );
  const gap = literacy && nation ? literacy.value - nation.value : null;
  const gapText =
    gap === null
      ? null
      : phrase.gapNational(
          N.fixed(Math.abs(gap), 1),
          Math.abs(gap) < 0.05 ? "same" : gap > 0 ? "above" : "below",
        );

  /* Literacy of women and men: Nepal against its provinces; anywhere else,
     this place against each of its ancestors. */
  const sexRows = known(
    await Promise.all(
      (isNepal ? [place, ...provs] : [place, ...ancestors]).map(async (p) => {
        const s = await literacyBySex(p);
        return s.women !== undefined && s.men !== undefined
          ? { id: p.place_id, name: nmq(p), women: s.women, men: s.men }
          : null;
      }),
    ),
  );
  const mySex = sexRows[0];
  const nepalSex = sexRows.find((r) => r.id === nepal?.place_id && r !== mySex);
  const sexFindingText =
    mySex && mySex.men > mySex.women
      ? phrase.sexGap(
          N.fixed(mySex.men - mySex.women, 1),
          nm(place),
          nepalSex ? N.fixed(nepalSex.men - nepalSex.women, 1) : null,
        )
      : undefined;

  const p5Total = literacyBreakdown.reduce((n, r) => n + r.all, 0);
  const canWrite = literacyBreakdown.find((r) => r.status === "can_read_and_write");
  const canReadWriteText =
    canWrite && p5Total
      ? phrase.canReadWrite(N.int(Math.round((canWrite.all / p5Total) * 100)))
      : undefined;

  /* Age bands: their own reference period, often a projection. */
  const bandYear = pop ? (pop.bandPeriod ?? pop.period) : null;
  const bandIsProjection = pop?.bandPeriod != null && pop.bandPeriod !== pop.period;
  const bandTotal = pop ? pop.bands.reduce((s, b) => s + b.female + b.male, 0) : 0;
  const under15 = pop
    ? pop.bands
        .filter((b) => /^(0|5|10)-/.test(b.band))
        .reduce((s, b) => s + b.female + b.male, 0)
    : 0;
  /* Finding sentences are plain strings so the drawing's aria-label can carry
     them too: a label that names only the topic withholds what the chart shows. */
  const under15Text = bandTotal
    ? phrase.under15(N.int(Math.round((under15 / bandTotal) * 100)))
    : undefined;

  const explorer = children ?? siblings;
  const explorerNoun = explorer?.noun ?? "";
  const sections = known([
    { id: "overview", label: "Overview" },
    pop && { id: "population", label: "Population" },
    literacy && { id: "education", label: "Education" },
    amenities.length > 0 && { id: "households", label: "Households" },
    economicActivity && { id: "work", label: "Work" },
    (absentAbroad || absentByCountry || absentByReason) && {
      id: "abroad",
      label: "Abroad",
    },
    hasGdp && { id: "economy", label: "Economy" },
    hasBudget && { id: "budget", label: "Budget" },
    explorer?.map && {
      id: "places",
      label: children ? capital(children.noun) : "Nearby places",
    },
    isNepal && nationalTopics.length > 0 && { id: "domains", label: "Every domain" },
    { id: "sources", label: "Sources" },
  ]);

  const nameNeMissing = !place.name_ne && !isNepal;

  return (
    <div className="place-profile">
      <PlaceHeader
        name={`${place.name_en}${suffix}`}
        nameNe={place.name_ne}
        eyebrow={eyebrow}
        crumbs={[
          ...(isNepal
            ? []
            : [
                {
                  name: "Nepal",
                  href: "/np/",
                },
              ]),
          ...lineage.map((a) => ({ name: nm(a), href: href(a) })),
        ]}
        meta={
          nameNeMissing ? (
            <p className="text-ink-faint m-0 text-[12px]">
              {"No Nepali name is published for this place."}
            </p>
          ) : undefined
        }
        overview={
          <div className="place-overview">
            <dl className="place-facts">
              {pop && (
                <div>
                  <dt>
                    <a href="#population">Population</a>
                  </dt>
                  <dd>{formatNumber(pop.total)}</dd>
                  <dd>
                    {pop.period} {pop.status === "actual" ? "census" : pop.status}
                  </dd>
                </div>
              )}
              {households && (
                <div>
                  <dt>
                    <a href={amenities.length ? "#households" : "#population"}>
                      Households
                    </a>
                  </dt>
                  <dd>{formatNumber(households.value)}</dd>
                  <dd>{households.period} census</dd>
                </div>
              )}
              {size !== undefined && (
                <div>
                  <dt>People per household</dt>
                  <dd>{size.toFixed(2)}</dd>
                  <dd>{households?.period} census</dd>
                </div>
              )}
              {areaSqKm !== null && (
                <div>
                  <dt>Area</dt>
                  <dd>{formatNumber(Math.round(areaSqKm))} km²</dd>
                  <dd>
                    {density !== null
                      ? `${formatNumber(Math.round(density))} people per km²`
                      : "OCHA boundary"}
                  </dd>
                </div>
              )}
            </dl>
            {literacy && (
              <div className="place-benchmark">
                <h2>
                  <a href="#education">Literacy rate</a>
                </h2>
                <p>{literacy.period} census · Age 5 and over</p>
                <ul>
                  {[
                    { label: place.name_en, value: literacy.value },
                    ...literacyBenchmarks
                      .filter((b) => !b.isSelf)
                      .map((b) => {
                        const area = b.placeId ? byId.get(b.placeId) : undefined;
                        return { label: area ? nmq(area) : b.label, value: b.value };
                      }),
                  ].map(({ label, value }) => (
                    <li key={label} data-wide={label.length > 12}>
                      <span>{label}</span>
                      <span aria-hidden="true">
                        <span style={{ width: value + "%" }} />
                      </span>
                      <strong>{N.fixed(value, 1)}%</strong>
                    </li>
                  ))}
                </ul>
                {gapText && <p>{gapText}</p>}
              </div>
            )}
          </div>
        }
        jump={
          explorer?.map
            ? {
                label: children
                  ? `${formatNumber(children.rows.length)} ${children.noun}`
                  : "District map",
                href: "#places",
              }
            : undefined
        }
        details={
          <p className="m-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>{locatorSentence}</span>
            {place.ocha_pcode && (
              <span>
                <span className="text-ink-faint">OCHA P-code </span>
                <span className="bg-surface-sunken text-ink-faint rounded-[2px] px-1.5 py-0.5 font-mono text-[11px]">
                  {place.ocha_pcode}
                </span>
              </span>
            )}
          </p>
        }
        levels={levels}
        sections={sections}
        locator={locator ?? undefined}
        compareHref={
          isNepal
            ? "/compare/"
            : `/compare/?p=${encodeURI(
                href(place)
                  .replace(/^\/np\//, "")
                  .replace(/\/$/, ""),
              )}`
        }
        compareLabel={isNepal ? "Compare places" : `Compare ${place.name_en}${suffix}`}
      />

      <div className="place-content">
        <p className="profile-guide">Open a topic for charts, tables and sources.</p>
        {/* --------------------------------- Population & Demographics */}
        {pop && (
          <Section
            id="population"
            preview={{
              topic: "population",
              text:
                [
                  shareOfParent !== null && parent
                    ? `${shareOfParent.toFixed(1)}% of the population of ${nmq(parent)} in ${pop.period}.`
                    : null,
                  pop.laterEstimate
                    ? `${pop.laterEstimate.period} projection of ${formatNumber(pop.laterEstimate.value)} people.`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" ") || `${formatNumber(pop.total)} people in ${pop.period}.`,
            }}
            title={"Population & Demographics"}
            link={{
              href: "/topics/population/",
              label: "Population nationally",
            }}
            sub={isNepal ? undefined : phrase.stripHint(N.int(popPeers.size), noun)}
          >
            {!isNepal && popPeers.has(place.place_id) && (
              <div className="mb-14">
                <IndicatorRow
                  name={"Population"}
                  when={phrase.when(String(pop.period), "census")}
                  value={pop.total}
                  {...peersFor(popPeers, "population")}
                  focusId={place.place_id}
                  marks={[]}
                  accent={topic("population")}
                  noun={noun}
                  scale={popPeers.size > 20 ? "log" : "linear"}
                  within={within(popPeers)}
                />
                {size !== undefined && sizePeers.has(place.place_id) && (
                  <IndicatorRow
                    name={"People per household"}
                    when={phrase.when(String(pop.period), "census")}
                    value={size}
                    unit={PER_HOUSEHOLD}
                    {...peersFor(sizePeers, "people-per-household")}
                    focusId={place.place_id}
                    marks={known([
                      parentSize !== undefined &&
                        parent && { label: nmq(parent), value: parentSize },
                      nepalSize !== undefined && {
                        label: "Nepal",
                        value: nepalSize,
                      },
                    ])}
                    accent={topic("population")}
                    noun={noun}
                    within={within(sizePeers)}
                  />
                )}
                <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
                  {
                    "Source: National Statistics Office, 2021 census · Census count. People per household is population divided by households."
                  }
                </p>
                {place.place_type === "district" && (
                  <ResidenceNote place={place} mode="children" className="mt-2" />
                )}
              </div>
            )}

            {pop.bands.length > 0 && (
              <div className="max-w-3xl">
                <ChartFrame
                  title={"Age and sex structure"}
                  getData={placeData("population", true)}
                  finding={under15Text}
                  accent={topic("population")}
                  source={bandIsProjection ? "UNFPA" : "National Statistics Office"}
                  status={phrase.when(
                    String(bandYear ?? ""),
                    bandIsProjection ? "projection" : "census",
                  )}
                  about={
                    bandIsProjection
                      ? phrase.ageAboutProjection(
                          String(bandYear ?? ""),
                          String(pop.period),
                        )
                      : "Five-year age bands."
                  }
                  table={
                    <KitTable
                      caption={phrase.ageTableCaption(
                        nm(place),
                        String(bandYear ?? ""),
                      )}
                      columns={[
                        { label: "Age" },
                        { label: "Women", numeric: true },
                        { label: "Men", numeric: true },
                      ]}
                      rows={pop.bands.map((b) => ({
                        key: b.band,
                        cells: [b.band, N.int(b.female), N.int(b.male)],
                      }))}
                    />
                  }
                >
                  <Pyramid
                    bands={pop.bands}
                    caption={phrase.pyramidCaption(nm(place), String(bandYear ?? ""))}
                    finding={under15Text}
                  />
                </ChartFrame>
              </div>
            )}

            {disability && (
              <div className="mt-14 max-w-3xl">
                <DisabilityFrame
                  place={place}
                  disability={disability}
                  period={String(pop.period)}
                />
              </div>
            )}
          </Section>
        )}

        {/* ------------------------------------------------- Education */}
        {literacy && (
          <Section
            id="education"
            preview={{
              topic: "education",
              text: `${N.fixed(literacy.value, 1)}% of people aged 5 and over could read and write in ${literacy.period}.`,
            }}
            title={"Education"}
            link={{
              href: `/indicators/${indicatorSlug("literacy_rate")}/`,
              label: "Literacy nationally",
            }}
          >
            {!isNepal && litPeers.has(place.place_id) && (
              <div className="mb-14">
                <IndicatorRow
                  name={"Literacy rate"}
                  when={phrase.when(String(literacy.period), "census")}
                  value={literacy.value}
                  unit={literacy.unit}
                  {...peersFor(litPeers, "literacy_rate")}
                  focusId={place.place_id}
                  marks={known([
                    parent &&
                      parentLit &&
                      parent.place_type !== "country" && {
                        label: nmq(parent),
                        value: parentLit.value,
                      },
                    nation && { label: "Nepal", value: nation.value },
                  ])}
                  accent={topic("education")}
                  noun={noun}
                  within={within(litPeers)}
                />
                <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
                  {
                    "Source: National Statistics Office, 2021 census · Census count. Share of people aged 5 and over who can read and write."
                  }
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
                  getData={
                    isNepal
                      ? getDataFor("literacy_rate", "province", {
                          breakdown: true,
                          chartShowsAll: true,
                        })
                      : placeData("literacy_rate", true)
                  }
                  finding={sexFindingText}
                  accent={topic("education")}
                  source={"National Statistics Office"}
                  status={phrase.when(String(literacy.period), "census")}
                  about={
                    "Share of people aged 5 and over who can read and write. The gap is men minus women, in percentage points."
                  }
                  table={
                    <KitTable
                      caption={phrase.sexTableCaption(nm(place))}
                      columns={[
                        { label: "Place" },
                        { label: "Women", numeric: true },
                        { label: "Men", numeric: true },
                        { label: "Gap (points)", numeric: true },
                      ]}
                      highlight={nm(place)}
                      rows={sexRows.map((r) => ({
                        key: r.name,
                        cells: [
                          r.name,
                          `${N.fixed(r.women, 1)}%`,
                          `${N.fixed(r.men, 1)}%`,
                          N.fixed(r.men - r.women, 1),
                        ],
                      }))}
                    />
                  }
                >
                  <Dumbbell
                    items={sexRows}
                    order={isNepal ? "gap" : "given"}
                    focus={nm(place)}
                    caption={phrase.dumbbellCaption(nm(place), String(literacy.period))}
                    finding={sexFindingText}
                  />
                </ChartFrame>
              )}

              {literacyBreakdown.length > 0 && (
                <ChartFrame
                  title={"Literacy, out of every 100 people"}
                  getData={placeData("population_5plus", true)}
                  finding={canReadWriteText}
                  accent={topic("education")}
                  source={"National Statistics Office"}
                  status={phrase.when(String(literacy.period), "census")}
                  table={
                    <KitTable
                      caption={phrase.statusTableCaption(nm(place))}
                      columns={[
                        { label: "Literacy status" },
                        { label: "All", numeric: true },
                        { label: "Women", numeric: true },
                        { label: "Men", numeric: true },
                      ]}
                      rows={literacyBreakdown.map((r) => ({
                        key: r.label,
                        cells: [r.label, N.int(r.all), N.int(r.female), N.int(r.male)],
                      }))}
                    />
                  }
                >
                  <Waffle
                    caption={phrase.waffleCaption(nm(place), String(literacy.period))}
                    finding={canReadWriteText}
                    parts={literacyBreakdown.map((r) => ({
                      id: r.label,
                      label: r.label,
                      value: r.all,
                      // By the member id, not the label, which is in either language.
                      color:
                        r.status === "cannot_read_or_write"
                          ? "var(--color-ink-faint)"
                          : r.status === "can_read_and_write"
                            ? topic("education")
                            : r.status === "can_read_only"
                              ? "var(--color-seq-education-2)"
                              : "var(--color-line)",
                    }))}
                  />
                </ChartFrame>
              )}
              {educationLevels && (
                <AttainmentFrame
                  place={place}
                  educationLevels={educationLevels}
                  period={literacy.period}
                />
              )}
            </div>
          </Section>
        )}

        {/* ------------------------------------ households and work */}
        {
          <HouseholdsSection
            place={place}
            amenities={amenities}
            householdSize={householdSize}
            facilities={facilities}
            period={literacy?.period ?? "2021"}
          />
        }
        {economicActivity && (
          <WorkSection
            place={place}
            economicActivity={economicActivity}
            period={literacy?.period ?? "2021"}
          />
        )}
        <AbroadSection
          place={place}
          absentAbroad={absentAbroad}
          absentByCountry={absentByCountry}
          absentByReason={absentByReason}
          period={literacy?.period ?? "2021"}
        />
        {hasGdp && <EconomySection place={place} />}
        {hasBudget && (
          <BudgetSection
            compact
            place={place}
            ancestors={ancestors}
            peers={(children ?? siblings)?.rows ?? null}
            peerNoun={(children ?? siblings)?.noun ?? "places"}
            parentName={parent?.place_type === "country" ? "Nepal" : parent?.name_en}
            isLocal={!children}
          />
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
                : `Local governments in ${parent?.name_en} District`
            }
            sub={
              children
                ? `${children.rows.length} ${children.noun}. By population, 2021 census.`
                : `Where ${place.name_en} sits among the ${siblings?.rows.length} local governments of ${parent?.name_en}. By population, 2021 census.`
            }
            link={{ href: "/places/", label: "All places" }}
          >
            <ProvinceExplorer
              previewRows={6}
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
              noun={explorerNoun}
              bins={explorer.rows.length > 12 ? "quantile" : "linear"}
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
            {children && place.place_type === "district" && (
              <ResidenceNote place={place} mode="children" className="mt-4" />
            )}
            {children && place.place_type === "province" && (
              <ResidenceNote place={place} mode="districts" className="mt-4" />
            )}
            <div className="mt-6">
              <DataDisclosure
                count={explorer.rows.length}
                noun={explorer.noun}
                label={undefined}
              >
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
                    r.population !== null ? N.int(r.population) : "–",
                    r.households !== null ? N.int(r.households) : "–",
                    r.literacy !== null ? `${N.fixed(r.literacy, 1)}%` : "–",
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
            title={"Every domain"}
            sub={
              "Nepal is the only place with all ten. Below it, five census measures reach province, district and local government."
            }
            link={{ href: "/indicators/", label: "Indicator index" }}
          >
            <div className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {nationalTopics.map((tp) => (
                <div key={tp.slug} className="border-line border-t pt-3">
                  {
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
                  }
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
                  getData={placeData(distributions[0].indicatorId, true)}
                  finding={`${distributions[0].members[0].name} won ${distributions[0].members[0].value} of ${distributions[0].members.reduce((s, m) => s + m.value, 0)}.`}
                  accent={topic("elections")}
                  source={"Election Commission Nepal"}
                  status={"Election result"}
                  about={
                    "There is no national total here: these are seats won by each party, and their sum is the size of the house."
                  }
                  table={
                    <KitTable
                      caption={"Election results"}
                      columns={[
                        {
                          label: distributions[0].dimensionName,
                        },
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
                    caption={"Results by party"}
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
        <Section
          id="sources"
          title="Sources and coverage"
          preview={{
            topic: "population",
            text: "Publishers, dates and geographic coverage.",
          }}
        >
          <ul className="divide-line border-line m-0 list-none divide-y border-t p-0 text-[13px]">
            {sources.map((s) => (
              <li
                key={s.dataset_id}
                className="flex flex-wrap items-baseline gap-x-4 py-3"
              >
                <span className="text-ink">{s.title}</span>
                <span className="text-ink-faint text-[12px]">{s.publisher}</span>
                <span className="text-ink-faint tabular ml-auto text-[11px]">
                  {licenceText(s.licence)}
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
  lower = true,
): { id: string; name: string; sep: string }[] {
  const picks = [...inds]
    .sort((a, b) => Number(a.name.includes(",")) - Number(b.name.includes(",")))
    .slice(0, take);
  const sep = picks.some((p) => p.name.includes(",")) ? "; " : ", ";
  return picks.map((p) => ({
    id: p.id,
    name: lower ? p.name.replace(/\.$/, "").toLowerCase() : p.name.replace(/\.$/, ""),
    sep,
  }));
}
