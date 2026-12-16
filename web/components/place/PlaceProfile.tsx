import { INLINE_MAX, levelOf, stripSource, type StripMeasure } from "@/lib/strips";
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
import { IndicatorRow, QuickStat } from "@/components/kit/Stats";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { Pyramid } from "@/components/prototype/Pyramid";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { SeatGrid } from "@/components/prototype/SeatGrid";
import { Waffle } from "@/components/prototype/Waffle";
import { i18n, numbersFor, toDevanagariDigits, type Locale } from "@/lib/i18n";
import { localeHref, nameIn } from "@/lib/i18n/paths";
import { marked } from "@/components/kit/Marked";
import {
  AttainmentFrame,
  DisabilityFrame,
  HouseholdsSection,
  WorkSection,
} from "./CensusSections";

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

/** Raw observation status to its dictionary word. */
const STATUS_KEY = {
  actual: "status.census",
  projection: "status.projection",
  estimate: "status.estimate",
  provisional: "status.provisional",
  forecast: "status.forecast",
} as const;

/** The level below, and the peers of a level, as dictionary keys. */
const CHILD_PEERS = {
  country: "peers.province",
  province: "peers.district",
  district: "peers.local",
} as const;
const peersKey = (placeType: string) =>
  placeType === "province"
    ? "peers.province"
    : placeType === "district"
      ? "peers.district"
      : "peers.local";

export async function PlaceProfile({
  data,
  locale = "en",
}: {
  data: EditorialPlace;
  /** ADR-0012: the same page in either edition, every string from lib/i18n. */
  locale?: Locale;
}) {
  const L = i18n(locale);
  const N = numbersFor(locale);
  const ne = locale === "ne";
  const nm = (p: Place) => nameIn(p, locale);
  const mk = (text: string) => marked(text, locale);
  /** Years and age bands carry Latin digits in the data. */
  const yr = (y: string | number) => N.year(y);
  const statusWord = (raw: string) =>
    raw in STATUS_KEY ? L.t(STATUS_KEY[raw as keyof typeof STATUS_KEY]) : raw;
  /** A link only where the page exists in this edition. */
  const onlyEn = <T,>(v: T) => (ne ? undefined : v);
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
    absentAbroad,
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
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const hrefEn = (p: Place): string =>
    p.place_type === "country"
      ? "/np/"
      : p.place_type === "province"
        ? `/np/${p.slug}/`
        : `${hrefEn(byId.get(p.parent_place_id!)!)}${p.slug}/`;
  const href = (p: Place) => localeHref(hrefEn(p), locale);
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
    country: "type.country",
    province: "type.province",
    district: "type.district",
  } as const;
  const nmq = (p: Place) => {
    const n = nm(p);
    const key = TYPE_KEY[p.place_type as keyof typeof TYPE_KEY];
    return key && p.place_id !== place.place_id && n === nm(place)
      ? `${n} ${L.t(key)}`
      : n;
  };

  /* ------------------------------------------------------- identity */

  const suffix =
    place.place_type === "province"
      ? " Province"
      : place.place_type === "district"
        ? " District"
        : "";
  const typeNe = (t: string) =>
    L.t(
      t === "country"
        ? "type.country"
        : t === "province"
          ? "type.province"
          : t === "district"
            ? "type.district"
            : t === "metropolitan"
              ? "type.metropolitan"
              : t === "sub_metropolitan"
                ? "type.sub_metropolitan"
                : t === "municipality"
                  ? "type.municipality"
                  : t === "rural_municipality"
                    ? "type.rural_municipality"
                    : "type.local",
    );
  /* Nepali names carry their own type word ("धादिङ जिल्ला"), so the Nepali
     edition never appends one; the English edition adds " District". */
  const eyebrow = ne
    ? isNepal || place.place_type === "province"
      ? typeNe(place.place_type)
      : `${typeNe(place.place_type)} · ${parent ? nm(parent) : ""}`
    : isNepal
      ? "Country"
      : place.place_type === "province"
        ? "Province"
        : place.place_type === "district"
          ? `District · ${parent?.name_en} Province`
          : `${TYPE_NAME[place.place_type] ?? "Local government"} · ${parent?.name_en} District`;
  const locatorSentence = ne
    ? isNepal
      ? L.say("nepalLede", N.int(children?.rows.length ?? 7), N.int(77), N.int(753))
      : place.place_type === "province"
        ? L.say("provinceLede", N.int(children?.rows.length ?? 0))
        : place.place_type === "district"
          ? L.say(
              "districtLede",
              parent ? nm(parent) : "",
              N.int(children?.rows.length ?? 0),
            )
          : L.say(
              "localLede",
              typeNe(place.place_type),
              parent ? nm(parent) : "",
              grandparent ? nm(grandparent) : "",
              N.int(siblings?.rows.length ?? 0),
            )
    : isNepal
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
  const levelNames = ne
    ? [L.t("type.province"), L.t("type.district"), L.t("type.local")]
    : ["Province", "District", "Local government"];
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
        .sort((a, b) => a.name.localeCompare(b.name, ne ? "ne" : undefined)),
    });
    if (!current) break;
  }

  const locatorEn = await locatorFor(place);
  const locator =
    locatorEn && ne
      ? {
          ...locatorEn,
          label: L.say(
            "locatorAria",
            parent && parent.place_type !== "country" ? nm(parent) : L.t("place.nepal"),
            nm(place),
          ),
        }
      : locatorEn;

  /* ------------------------------------------------- peers and ranks */

  const t = place.place_type;
  const [popPeers, sizePeers, litPeers] = isNepal
    ? [new Map<string, number>(), new Map<string, number>(), new Map<string, number>()]
    : await Promise.all([
        peersOf("population", t),
        householdSizeOf(t),
        peersOf("literacy_rate", t),
      ]);
  const noun = ne ? L.t(peersKey(t)) : peerNoun(t);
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
          source: stripSource(
            m,
            measure,
            level,
            { id: place.place_id, name: nm(place) },
            locale,
          ),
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
      : L.say(
          "gapNational",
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
      ? L.say(
          "sexGap",
          N.fixed(mySex.men - mySex.women, 1),
          nm(place),
          nepalSex ? N.fixed(nepalSex.men - nepalSex.women, 1) : null,
        )
      : undefined;
  const sexFinding = sexFindingText ? mk(sexFindingText) : undefined;

  const p5Total = literacyBreakdown.reduce((n, r) => n + r.all, 0);
  const canWrite = literacyBreakdown.find((r) => r.status === "can_read_and_write");
  const canReadWriteText =
    canWrite && p5Total
      ? L.say("canReadWrite", N.int(Math.round((canWrite.all / p5Total) * 100)))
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
    ? L.say("under15", N.int(Math.round((under15 / bandTotal) * 100)))
    : undefined;

  const explorer = children ?? siblings;
  const childNoun =
    children && ne
      ? L.t(CHILD_PEERS[place.place_type as keyof typeof CHILD_PEERS] ?? "peers.local")
      : children?.noun;
  const explorerNoun = ne
    ? children
      ? (childNoun ?? "")
      : L.t(peersKey(place.place_type))
    : (explorer?.noun ?? "");
  const sections = known([
    { id: "overview", label: L.t("section.overview") },
    pop && { id: "population", label: L.t("section.population") },
    literacy && { id: "education", label: L.t("section.education") },
    !ne && amenities.length > 0 && { id: "households", label: "Households" },
    !ne && economicActivity && { id: "work", label: "Work" },
    explorer?.map && {
      id: "places",
      label: children
        ? ne
          ? (childNoun ?? "")
          : capital(children.noun)
        : L.t("section.context"),
    },
    isNepal &&
      nationalTopics.length > 0 && { id: "domains", label: L.t("section.domains") },
    { id: "sources", label: L.t("section.sources") },
  ]);
  const nameNeMissing = !place.name_ne && !isNepal;

  return (
    <div>
      <PlaceHeader
        locale={locale}
        name={ne ? nm(place) : `${place.name_en}${suffix}`}
        nameLang={ne && nameNeMissing ? "en" : undefined}
        /* On ne the English name is the secondary line, unless it is already the
           primary one because no Nepali name is published. */
        nameNe={
          ne ? (nameNeMissing ? null : `${place.name_en}${suffix}`) : place.name_ne
        }
        eyebrow={eyebrow}
        crumbs={[
          ...(isNepal
            ? []
            : [
                {
                  name: ne ? L.t("place.nepal") : "Nepal",
                  href: localeHref("/np/", locale),
                },
              ]),
          ...lineage.map((a) => ({ name: nm(a), href: href(a) })),
        ]}
        meta={
          <>
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>{locatorSentence}</span>
              <span
                lang={ne ? "en" : undefined}
                className="bg-surface-sunken text-ink-faint rounded-[2px] px-1.5 py-0.5 font-mono text-[11px]"
              >
                {place.ocha_pcode}
              </span>
            </p>
            {nameNeMissing && (
              <p className="text-ink-faint mt-1.5 text-[12px]">
                {ne
                  ? `${L.t("place.nameMissing")}।`
                  : "No Nepali name is published for this place."}
              </p>
            )}
          </>
        }
        levels={levels}
        sections={sections}
        locator={locator ?? undefined}
        compareHref={onlyEn("/compare/")}
      />

      <div className="space-y-20">
        {/* ------------------------------------------------- overview */}
        <section id="overview" className="scroll-mt-32">
          <h2 className="sr-only">{L.t("section.overview")}</h2>
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-4">
            {pop && (
              <QuickStat
                locale={locale}
                label={L.t("measure.population")}
                value={pop.total}
                when={
                  ne
                    ? L.say("when", yr(pop.period), statusWord(pop.status))
                    : `${pop.period} ${pop.status === "actual" ? "census" : pop.status}`
                }
                accent={topic("population")}
                extra={
                  <div className="space-y-0.5">
                    {shareOfParent !== null && parent && !ne && (
                      <p className="text-ink-faint m-0">
                        <span className="text-ink-soft tabular">
                          {shareOfParent.toFixed(1)}%
                        </span>{" "}
                        of {parent.name_en}
                      </p>
                    )}
                    {shareOfParent !== null && parent && ne && (
                      <p className="text-ink-faint m-0">
                        {L.say("shareOf", `${N.fixed(shareOfParent, 1)}%`, nm(parent))}
                      </p>
                    )}
                    {pop.laterEstimate && !ne && (
                      <p className="text-ink-faint m-0">
                        <span className="text-ink-soft tabular">
                          {formatNumber(pop.laterEstimate.value)}
                        </span>{" "}
                        in the {pop.laterEstimate.period} projection
                      </p>
                    )}
                    {pop.laterEstimate && ne && (
                      <p className="text-ink-faint m-0">
                        {L.say(
                          "laterEstimate",
                          N.int(pop.laterEstimate.value),
                          yr(pop.laterEstimate.period),
                        )}
                      </p>
                    )}
                  </div>
                }
              />
            )}
            {households && (
              <QuickStat
                locale={locale}
                label={L.t("measure.households")}
                value={households.value}
                when={
                  ne
                    ? L.say("when", yr(households.period), L.t("status.census"))
                    : `${households.period} census`
                }
                accent={topic("population")}
                extra={
                  size !== undefined &&
                  (ne ? (
                    <p className="text-ink-faint m-0">
                      {L.say("perHousehold", N.fixed(size, 2))}
                    </p>
                  ) : (
                    <p className="text-ink-faint m-0">
                      <span className="text-ink-soft tabular">{size.toFixed(2)}</span>{" "}
                      people per household
                    </p>
                  ))
                }
              />
            )}
            {areaSqKm !== null && (
              <QuickStat
                locale={locale}
                label={L.t("measure.area")}
                value={areaSqKm}
                text={
                  ne
                    ? L.say("areaKm", N.int(Math.round(areaSqKm)))
                    : `${formatNumber(Math.round(areaSqKm))} km²`
                }
                when={L.t("label.boundary")}
                accent={topic("environment")}
                extra={
                  density !== null &&
                  (ne ? (
                    <p className="text-ink-faint m-0">
                      {`${N.int(density)} ${L.t("measure.density")}`}
                    </p>
                  ) : (
                    <p className="text-ink-faint m-0">
                      <span className="text-ink-soft tabular">
                        {density.toFixed(0)}
                      </span>{" "}
                      people per km²
                    </p>
                  ))
                }
              />
            )}
            {literacy && (
              <QuickStat
                locale={locale}
                label={L.t("measure.literacy")}
                value={literacy.value}
                unit={literacy.unit}
                when={
                  ne
                    ? L.say("whenAged5", yr(literacy.period))
                    : `${literacy.period} census, aged 5 and over`
                }
                accent={topic("education")}
                compare={literacyBenchmarks
                  .filter((b) => !b.isSelf)
                  .map((b) => {
                    const p = b.placeId ? byId.get(b.placeId) : undefined;
                    return { label: p ? nmq(p) : b.label, value: b.value };
                  })}
                extra={gapText && <p className="text-ink-soft m-0">{gapText}</p>}
              />
            )}
          </div>
        </section>

        {/* --------------------------------- Population & Demographics */}
        {pop && (
          <Section
            id="population"
            title={L.t("topic.population")}
            link={onlyEn({
              href: "/topics/population/",
              label: "Population nationally",
            })}
            sub={isNepal ? undefined : L.say("stripHint", N.int(popPeers.size), noun)}
          >
            {!isNepal && popPeers.has(place.place_id) && (
              <div className="mb-14">
                <IndicatorRow
                  locale={locale}
                  name={L.t("measure.population")}
                  when={L.say("when", yr(pop.period), L.t("status.census"))}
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
                    locale={locale}
                    name={L.t("measure.householdSize")}
                    when={L.say("when", yr(pop.period), L.t("status.census"))}
                    value={size}
                    unit={PER_HOUSEHOLD}
                    {...peersFor(sizePeers, "people-per-household")}
                    focusId={place.place_id}
                    marks={known([
                      parentSize !== undefined &&
                        parent && { label: nmq(parent), value: parentSize },
                      nepalSize !== undefined && {
                        label: L.t("place.nepal"),
                        value: nepalSize,
                      },
                    ])}
                    accent={topic("population")}
                    noun={noun}
                    within={within(sizePeers)}
                  />
                )}
                <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
                  {ne
                    ? L.t("source.householdNote")
                    : "Source: National Statistics Office, 2021 census · Census count. People per household is population divided by households."}
                </p>
              </div>
            )}

            {pop.bands.length > 0 && (
              <div className="max-w-3xl">
                <ChartFrame
                  locale={locale}
                  title={L.t("title.ageSex")}
                  finding={under15Text}
                  accent={topic("population")}
                  source={L.t(bandIsProjection ? "org.unfpa" : "org.nso")}
                  status={L.say(
                    "when",
                    yr(bandYear ?? ""),
                    L.t(bandIsProjection ? "status.projection" : "status.census"),
                  )}
                  about={
                    bandIsProjection
                      ? L.say("ageAboutProjection", yr(bandYear ?? ""), yr(pop.period))
                      : L.t("label.ageBands")
                  }
                  csv={{
                    filename: `age-sex-${place.slug}`,
                    header: ["age_band", "women", "men"],
                    rows: pop.bands.map((b) => [b.band, b.female, b.male]),
                  }}
                  table={
                    <KitTable
                      caption={mk(
                        L.say("ageTableCaption", nm(place), yr(bandYear ?? "")),
                      )}
                      columns={[
                        { label: L.t("label.age") },
                        { label: L.t("label.women"), numeric: true },
                        { label: L.t("label.men"), numeric: true },
                      ]}
                      rows={pop.bands.map((b) => ({
                        key: b.band,
                        cells: [
                          ne ? toDevanagariDigits(b.band) : b.band,
                          N.int(b.female),
                          N.int(b.male),
                        ],
                      }))}
                    />
                  }
                >
                  <Pyramid
                    locale={locale}
                    bands={pop.bands}
                    caption={L.say("pyramidCaption", nm(place), yr(bandYear ?? ""))}
                    finding={under15Text}
                  />
                </ChartFrame>
              </div>
            )}

            {!ne && disability && (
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
            title={L.t("section.education")}
            link={onlyEn({
              href: `/indicators/${indicatorSlug("literacy_rate")}/`,
              label: "Literacy nationally",
            })}
          >
            {!isNepal && litPeers.has(place.place_id) && (
              <div className="mb-14">
                <IndicatorRow
                  locale={locale}
                  name={L.t("measure.literacy")}
                  when={L.say("when", yr(literacy.period), L.t("status.census"))}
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
                    nation && { label: L.t("place.nepal"), value: nation.value },
                  ])}
                  accent={topic("education")}
                  noun={noun}
                  within={within(litPeers)}
                />
                <p className="border-line text-ink-faint border-t pt-2 text-[12px]">
                  {ne
                    ? L.t("source.literacyNote")
                    : "Source: National Statistics Office, 2021 census · Census count. Share of people aged 5 and over who can read and write."}
                </p>
              </div>
            )}

            <div className="grid gap-x-14 gap-y-16 lg:grid-cols-2">
              {sexRows.length > 1 && (
                <ChartFrame
                  locale={locale}
                  title={L.t(
                    isNepal ? "title.literacySexProvince" : "title.literacySex",
                  )}
                  finding={sexFinding}
                  accent={topic("education")}
                  source={L.t("org.nso")}
                  status={L.say("when", yr(literacy.period), L.t("status.census"))}
                  about={L.t("about.literacy")}
                  csv={{
                    filename: `literacy-by-sex-${place.slug}`,
                    header: ["place", "women_pct", "men_pct"],
                    rows: sexRows.map((r) => [r.name, r.women, r.men]),
                  }}
                  table={
                    <KitTable
                      caption={mk(L.say("sexTableCaption", nm(place)))}
                      columns={[
                        { label: L.t("label.place") },
                        { label: L.t("label.women"), numeric: true },
                        { label: L.t("label.men"), numeric: true },
                        { label: L.t("label.gapPoints"), numeric: true },
                      ]}
                      highlight={nm(place)}
                      rows={sexRows.map((r) => ({
                        key: r.name,
                        cells: [
                          mk(r.name),
                          `${N.fixed(r.women, 1)}%`,
                          `${N.fixed(r.men, 1)}%`,
                          N.fixed(r.men - r.women, 1),
                        ],
                      }))}
                    />
                  }
                >
                  <Dumbbell
                    locale={locale}
                    items={sexRows}
                    order={isNepal ? "gap" : "given"}
                    focus={nm(place)}
                    caption={L.say("dumbbellCaption", nm(place), yr(literacy.period))}
                    finding={sexFindingText}
                  />
                </ChartFrame>
              )}

              {literacyBreakdown.length > 0 && (
                <ChartFrame
                  locale={locale}
                  title={L.t("title.literacyPer100")}
                  finding={canReadWriteText}
                  accent={topic("education")}
                  source={L.t("org.nso")}
                  status={L.say("when", yr(literacy.period), L.t("status.census"))}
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
                      caption={mk(L.say("statusTableCaption", nm(place)))}
                      columns={[
                        { label: L.t("label.literacyStatus") },
                        { label: L.t("label.all"), numeric: true },
                        { label: L.t("label.women"), numeric: true },
                        { label: L.t("label.men"), numeric: true },
                      ]}
                      rows={literacyBreakdown.map((r) => ({
                        key: r.label,
                        cells: [r.label, N.int(r.all), N.int(r.female), N.int(r.male)],
                      }))}
                    />
                  }
                >
                  <Waffle
                    locale={locale}
                    caption={L.say("waffleCaption", nm(place), yr(literacy.period))}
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
              {!ne && educationLevels && (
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
        {!ne && (
          <HouseholdsSection
            place={place}
            amenities={amenities}
            absentAbroad={absentAbroad}
            period={literacy?.period ?? "2021"}
          />
        )}
        {!ne && economicActivity && (
          <WorkSection
            place={place}
            economicActivity={economicActivity}
            period={literacy?.period ?? "2021"}
          />
        )}

        {/* ------------------------------ the level below, or the peers */}
        {explorer && explorer.map && (
          <Section
            id="places"
            title={
              children
                ? children.noun === "local governments"
                  ? L.t("title.localGovs")
                  : children.noun === "provinces"
                    ? L.t("title.provincesByPop")
                    : children.noun === "districts"
                      ? L.t("title.districtsByPop")
                      : capital(children.noun)
                : L.t("section.context")
            }
            sub={
              ne
                ? children
                  ? L.say("childrenSub", N.int(children.rows.length), childNoun ?? "")
                  : mk(
                      L.say(
                        "siblingsSub",
                        nm(place),
                        N.int(siblings?.rows.length ?? 0),
                        parent ? nm(parent) : "",
                      ),
                    )
                : children
                  ? `${children.rows.length} ${children.noun}. By population, 2021 census.`
                  : `Where ${place.name_en} sits among the ${siblings?.rows.length} local governments of ${parent?.name_en}. By population, 2021 census.`
            }
            link={onlyEn({ href: "/places/", label: "All places" })}
          >
            <ProvinceExplorer
              locale={locale}
              features={explorer.map.features}
              metrics={explorer.map.metrics}
              rows={explorer.rows.map((r) => ({
                placeId: r.placeId,
                name: r.name,
                // The Nepali edition's name is already Nepali; no second line.
                nameNe: ne ? null : r.nameNe,
                href: r.href,
              }))}
              width={explorer.map.width}
              height={explorer.map.height}
              noun={explorerNoun}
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
              <DataDisclosure
                count={explorer.rows.length}
                noun={explorer.noun}
                label={
                  ne
                    ? L.say("viewAll", N.int(explorer.rows.length), explorerNoun)
                    : undefined
                }
              >
                <DataGrid
                  locale={locale}
                  caption={
                    ne
                      ? L.say(
                          "gridCaption",
                          children ? nm(place) : parent ? nm(parent) : "",
                          explorerNoun,
                        )
                      : `${children ? place.name_en : parent?.name_en} by ${explorer.noun}, census`
                  }
                  columns={[
                    L.t("label.place"),
                    { label: L.t("label.type"), numeric: false },
                    L.t("measure.population"),
                    L.t("measure.households"),
                    L.t("measure.literacyShort"),
                  ]}
                  rows={explorer.rows.map((r) => [
                    r.name,
                    ne
                      ? typeNe(r.placeType)
                      : (TYPE_LABEL[r.placeType] ?? r.placeType).toLowerCase(),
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
            title={L.t("section.domains")}
            sub={L.t("domains.sub")}
            link={onlyEn({ href: "/indicators/", label: "Indicator index" })}
          >
            <div className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {nationalTopics.map((tp) => (
                <div key={tp.slug} className="border-line border-t pt-3">
                  {ne ? (
                    <span className="text-ink flex items-center gap-2 text-[14px] font-semibold">
                      <span
                        aria-hidden
                        className="h-3 w-[3px]"
                        style={{ background: topic(tp.slug) }}
                      />
                      {tp.name}
                    </span>
                  ) : (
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
                  )}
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
                  locale={locale}
                  title={
                    ne
                      ? L.say(
                          "electionsTitle",
                          distributions[0].dimensionNameNe ??
                            distributions[0].dimensionName,
                          yr(distributions[0].period),
                        )
                      : `Elections: ${distributions[0].dimensionName.toLowerCase()} results, ${distributions[0].period}`
                  }
                  finding={
                    ne
                      ? L.say(
                          "wonOf",
                          distributions[0].members[0].nameNe ??
                            distributions[0].members[0].name,
                          N.int(distributions[0].members[0].value),
                          N.int(
                            distributions[0].members.reduce((s, m) => s + m.value, 0),
                          ),
                        )
                      : `${distributions[0].members[0].name} won ${distributions[0].members[0].value} of ${distributions[0].members.reduce((s, m) => s + m.value, 0)}.`
                  }
                  accent={topic("elections")}
                  source={L.t("org.ecn")}
                  status={L.t("status.election")}
                  about={L.t("about.elections")}
                  csv={{
                    filename: "election-results",
                    header: [distributions[0].dimensionName.toLowerCase(), "value"],
                    rows: distributions[0].members.map((m) => [m.name, m.value]),
                  }}
                  table={
                    <KitTable
                      caption={L.t("title.electionResults")}
                      columns={[
                        {
                          label: ne
                            ? (distributions[0].dimensionNameNe ??
                              distributions[0].dimensionName)
                            : distributions[0].dimensionName,
                        },
                        { label: L.t("label.value"), numeric: true },
                      ]}
                      rows={distributions[0].members.map((m) => ({
                        key: m.memberId,
                        cells: [
                          ne ? (m.nameNe ?? m.name) : m.name,
                          ne ? N.int(m.value) : m.value,
                        ],
                      }))}
                    />
                  }
                >
                  <SeatGrid
                    locale={locale}
                    caption={L.t("title.resultsByParty")}
                    color={topic("elections")}
                    parties={distributions[0].members.map((m) => ({
                      id: m.memberId,
                      name: ne ? (m.nameNe ?? m.name) : m.name,
                      seats: m.value,
                    }))}
                  />
                </ChartFrame>
              </div>
            )}
          </Section>
        )}

        {/* -------------------------------------------------- sources */}
        <Section id="sources" title={L.t("section.sourcesLong")}>
          <ul className="divide-line border-line m-0 list-none divide-y border-t p-0 text-[13px]">
            {sources.map((s) => (
              <li
                key={s.dataset_id}
                className="flex flex-wrap items-baseline gap-x-4 py-3"
              >
                {/* Dataset titles have no Nepali form in the catalog; shown as
                    published and marked English, like a name with no name_ne. */}
                <span className="text-ink" lang={ne ? "en" : undefined}>
                  {s.title}
                </span>
                {ne && s.publisher_name_ne ? (
                  <span className="text-ink-faint text-[12px]">
                    {s.publisher_name_ne}
                  </span>
                ) : (
                  <span
                    className="text-ink-faint text-[12px]"
                    lang={ne ? "en" : undefined}
                  >
                    {s.publisher}
                  </span>
                )}
                <span
                  className="text-ink-faint tabular ml-auto text-[11px]"
                  lang={ne ? "en" : undefined}
                >
                  {s.licence}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-ink-faint mt-5 max-w-[70ch] text-[12px] leading-relaxed">
            {ne ? (
              isNepal ? (
                L.say("coverageNepal", N.int(5), N.int(nationalOnly.length + 5))
              ) : (
                L.say(
                  "coverageLocal",
                  namesInline(nationalOnly, 3, false)
                    .map((i) => i.name)
                    .join(", ")
                    .replace(/, ([^,]*)$/, " र $1"),
                )
              )
            ) : isNepal ? (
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
