/**
 * Computed sentences shown on the site, one function per sentence.
 *
 * These were the English half of a two-language dictionary until the Nepali
 * edition was withdrawn (ADR-0014). They stay functions, not inline template
 * strings, because several components share them and an accessible name
 * should read the same wherever the sentence appears.
 */

export const phrase = {
  /** "109th of 753", in a tooltip where the noun is already clear. */
  rankShort: ((o, of) => `${o} of ${of}`) satisfies (
    ...a: [ordinal: string, of: string]
  ) => string,
  /** The accessible name of a strip of every peer, with this place on it. */
  stripAria: ((m, p, v, o, of, noun, lo, hi) =>
    `${m}: ${p} ${v}, ${o} of ${of} ${noun}. Range ${lo} to ${hi}.`) satisfies (
    ...a: [
      measure: string,
      place: string,
      value: string,
      ordinal: string,
      of: string,
      noun: string,
      lo: string,
      hi: string,
    ]
  ) => string,
  /** The same, with no place picked out. */
  stripAriaRange: ((m, of, noun, lo, hi) =>
    `${m} across ${of} ${noun}, from ${lo} to ${hi}.`) satisfies (
    ...a: [measure: string, of: string, noun: string, lo: string, hi: string]
  ) => string,
  /** Accessible name of a chart's Chart/Table tabs. */
  chartViews: ((t) => `${t}: view`) satisfies (...a: [title: string]) => string,
  /** Tooltip heading on the age pyramid: "Age 20-24". */
  ageBand: ((b) => `Age ${b}`) satisfies (...a: [band: string]) => string,
  /** "8.4% of everyone" */
  shareOfEveryone: ((p) => `${p}% of everyone`) satisfies (
    ...a: [pct: string]
  ) => string,
  /** "Gap 6.1 points" in the dumbbell's tooltip. */
  gapPoints: ((p) => `Gap ${p} percentage points`) satisfies (
    ...a: [points: string]
  ) => string,
  /** "12,345 people" */
  people: ((n) => `${n} people`) satisfies (...a: [count: string]) => string,
  /** Accessible name of a choropleth: "Map of Nepal's districts by Population". */
  mapAria: ((n, m) => `Map of Nepal's ${n} by ${m}`) satisfies (
    ...a: [noun: string, measure: string]
  ) => string,
  /** Tooltip on the map: "Ranks 3 of 13 on population". */
  ranksOn: ((r, of, m) => `Ranks ${r} of ${of} on ${m}`) satisfies (
    ...a: [rank: string, of: string, measure: string]
  ) => string,
  /** "Districts ranked by literacy rate" */
  rankedBy: ((n, m) => `${n} ranked by ${m}`) satisfies (
    ...a: [noun: string, measure: string]
  ) => string,
  otherParties: ((n) => `${n} other parties`) satisfies (
    ...a: [count: string]
  ) => string,
  /** "125 seats"; the raw count picks the English plural. */
  seats: ((n, raw) => `${n} ${raw === 1 ? "seat" : "seats"}`) satisfies (
    ...a: [count: string, raw: number]
  ) => string,
  under15: ((n) => `${n} in every 100 people are under 15.`) satisfies (
    ...a: [n: string]
  ) => string,
  ageAboutProjection: ((b, c) =>
    `Five-year bands from UNFPA's ${b} projection, a different reference period from the ${c} census count above. UNFPA publishes age detail down to district level and no further.`) satisfies (
    ...a: [bandYear: string, censusYear: string]
  ) => string,
  ageTableCaption: ((p, y) => `${p} population by age and sex, ${y}`) satisfies (
    ...a: [place: string, year: string]
  ) => string,
  pyramidCaption: ((p, y) =>
    `${p} population by five-year age group and sex, ${y}`) satisfies (
    ...a: [place: string, year: string]
  ) => string,
  /** The gap finding; the Nepal comparison is dropped on Nepal's own page. */
  sexGap: ((g, p, n) =>
    `${g} percentage points between men and women in ${p}${n ? `, against ${n} for Nepal` : ""}.`) satisfies (
    ...a: [points: string, place: string, nepalPoints: string | null]
  ) => string,
  sexTableCaption: ((p) => `Literacy of women and men, ${p}`) satisfies (
    ...a: [place: string]
  ) => string,
  dumbbellCaption: ((p, y) =>
    `Literacy rate of women and men, ${p}, ${y} census`) satisfies (
    ...a: [place: string, year: string]
  ) => string,
  canReadWrite: ((n) =>
    `${n} in every 100 people aged 5 and over can read and write.`) satisfies (
    ...a: [n: string]
  ) => string,
  statusTableCaption: ((p) =>
    `Population aged 5 and over by literacy status and sex, ${p}`) satisfies (
    ...a: [place: string]
  ) => string,
  waffleCaption: ((p, y) =>
    `Literacy status of people aged 5 and over in ${p}, out of 100, ${y} census`) satisfies (
    ...a: [place: string, year: string]
  ) => string,
  /** "2021 census" / "2023 projection" */
  when: ((y, s) => `${y} ${s}`) satisfies (
    ...a: [year: string, status: string]
  ) => string,
  /** "Matches the national figure" / "3.6 percentage points above the national figure" */
  gapNational: ((p, d) =>
    d === "same"
      ? "Matches the national figure"
      : `${p} percentage points ${d === "above" ? "above" : "below"} the national figure`) satisfies (
    ...a: [points: string, direction: "above" | "below" | "same"]
  ) => string,
  /** The hint under a strip of every peer. */
  stripHint: ((n, noun) =>
    `Each dot is one of Nepal's ${n} ${noun}. Hover or tap a dot to see which.`) satisfies (
    ...a: [count: string, noun: string]
  ) => string,
};

/**
 * What a figure says when the dataset that produced it cannot be resolved.
 * Shown instead of borrowing another source's name: a boundary publisher
 * credited for an election result is worse than a visible gap, and
 * `lib/data.test.ts` fails if any published headline reaches this state.
 */
export const ATTRIBUTION_UNAVAILABLE = "Attribution unavailable";
