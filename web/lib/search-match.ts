/*
  Matching and ranking for site search.

  Pure functions over the parsed search index, so the browser and the tests run
  the same code: Search.tsx renders what `search()` returns and does nothing
  clever of its own. Text folding lives in search-normalize.mjs, which the index
  builders share.

  What a query can be, in the order they are tried:

  1. "A vs B" (up to five places). Each side must resolve to a place by its
     name, published alternative spelling, type word or parent. If every side
     resolves to exactly one place, the single result is the comparison;
     otherwise each combination is offered and nothing is chosen for the
     reader.
  2. "place ward N": that local government's Wards section, if it has a ward
     N, and otherwise a statement of how many it has. There are no ward pages.
  3. "district measure" or "measure by province": the indicator page, which
     draws every district or province, if the indicator reaches that level.
  4. "place measure" (or "measure place"), when the whole query is not itself a
     place name. The measure is matched against names the site already uses:
     indicator names, topic names and place-page section labels. The answer is
     the place page's section if that place's page has it, the indicator page
     if the indicator is published at that level but has no section, and
     otherwise a plain statement that it is not published for that place, with
     a link to where it is. No value is ever produced here.
  5. Everything else: a ranked list of places, topics, indicators and datasets.

  Ranking is in tiers: an exact name (or the published Nepali name, with or
  without its type suffix) beats a published alternative spelling or the
  abbreviation the site's maps print (KTM), which beats
  name-plus-parent, which beats a prefix, a word inside a name, a substring,
  and finally a match on the parent line. A type word in the query ("District",
  "Metropolitan City", "गाउँपालिका") promotes places of that type above every
  place of another type. Within a tier, topics come before indicators before
  places before datasets, then coarser places before finer ones.

  Two kinds of forgiveness come after all of that, and only after it:

  - Everyday words. "voter", "electricity", "toilet" and a few dozen others
    stand for the indicators and topics the site publishes under their
    official names (search-aliases.ts). A word that names a page by alias
    ranks with a prefix match, so the page's own title still wins.
  - Near spellings of a place. When nothing matches a query exactly or as a
    prefix, places whose name (or published alternative spelling) is within
    a small edit distance are offered -- one edit for a query of 5 to 8
    letters, two for 9 or more, transpositions counting as one. "dhadng"
    finds Dhading. This only ranks names the index already carries and says
    so above the results; it never creates a spelling, never feeds a
    comparison or a place-plus-measure answer, and has nothing to do with the
    pipeline, where fuzzy matching is forbidden for joins (CLAUDE.md).

  Ambiguity is reported, not resolved. When two or more results tie at the top
  on an exact name -- Kathmandu the district and Kathmandu the metropolitan
  city; the four Madis -- `ambiguous` is true and Search.tsx refuses to act on
  Enter until the reader has chosen. Sending someone to the wrong level of
  government on a guess is worse than asking.
*/

import {
  compact,
  fold,
  nepaliBase,
  normalise,
  splitType,
  TYPE_FROM_CODE,
  TYPE_LABEL,
  TYPE_ORDER,
} from "./search-normalize.mjs";

export type Kind = "place" | "topic" | "indicator" | "dataset";

/** One record in public/search-index.json. */
export type Entry = {
  k: Kind;
  /** English title, as published */
  t: string;
  /** Nepali name, as published */
  n: string | null;
  /** Context: parents' names for a place, topic for an indicator, publisher… */
  c: string;
  /** href */
  h: string;
  /** Place type, one letter (TYPE_CODE in search-normalize.mjs) */
  y?: string;
  /** Alternative spellings a source publishes for this place */
  a?: string[];
  /** Place-page sections present, as a bit mask over `sections` */
  s?: number;
  /** Place-page section an indicator or topic is about */
  x?: string;
  /** Levels an indicator is published at: letters from "npdl" */
  v?: string;
  /** The abbreviation the site's maps print for this place (map-short-names.json) */
  l?: string;
  /** How many wards a local government's Wards section lists, numbered from 1 */
  r?: number;
};

export type IndexFile =
  | Entry[]
  | {
      sections: string[];
      defaults: Record<string, number>;
      entries: Entry[];
      /** Everyday words and the pages they name (search-aliases.ts) */
      w?: [string[], string[]][];
    };

/** Section anchors on a place page, in mask bit order, with their nav labels. */
export const SECTIONS: { id: string; label: string }[] = [
  { id: "population", label: "Population" },
  { id: "education", label: "Education" },
  { id: "households", label: "Households" },
  { id: "work", label: "Work" },
  { id: "abroad", label: "Abroad" },
  { id: "economy", label: "Economy" },
  { id: "budget", label: "Budget" },
  { id: "poverty", label: "Poverty" },
  { id: "health", label: "Health" },
  { id: "disasters", label: "Disasters" },
  { id: "rainfall", label: "Rainfall" },
];

export const KIND_LABEL: Record<Kind, string> = {
  place: "Place",
  topic: "Topic",
  indicator: "Indicator",
  dataset: "Dataset",
};

// Rank kinds so a search for "population" surfaces the indicator before 700
// place names that happen to match nothing better.
const KIND_RANK: Record<Kind, number> = {
  topic: 0,
  indicator: 1,
  place: 2,
  dataset: 3,
};

export const MAX_RESULTS = 10;

/** An entry with its folded match fields computed once, at load. */
export type Prepared = {
  e: Entry;
  type: string | null;
  sections: Set<string>;
  ft: string;
  fk: string;
  fn: string;
  fnk: string;
  fnb: string;
  fnbk: string;
  fa: string[];
  fak: string[];
  /** The other names as written, in `fa` order: published spellings, then the map label */
  an: string[];
  fc: string;
};

export type SearchIndex = {
  entries: Prepared[];
  measures: Measure[];
  /** Normalised everyday word to the pages it names, best first. */
  aliases: Map<string, string[]>;
};

/** An everyday-word table keyed by normalised word. */
export function aliasMap(table: [string[], string[]][]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const [words, hrefs] of table) {
    for (const w of words) map.set(normalise(w), hrefs);
  }
  return map;
}

/**
 * The pages an everyday word stands for, best first, or [] if it is not one.
 * `text` should already be normalised; a trailing plural "s" is tried off.
 */
export function aliasLookup(map: Map<string, string[]>, text: string): string[] {
  if (!text) return [];
  return (
    map.get(text) ?? (text.endsWith("s") ? map.get(text.slice(0, -1)) : undefined) ?? []
  );
}

type Measure = {
  label: string;
  ft: string;
  fk: string;
  fn: string;
  fnk: string;
  section: string | null;
  href: string | null;
  levels: string | null;
  kind: "indicator" | "topic" | "section";
};

export function prepare(file: IndexFile): SearchIndex {
  const entries = Array.isArray(file) ? file : file.entries;
  const sectionIds = Array.isArray(file) ? SECTIONS.map((s) => s.id) : file.sections;
  const defaults = Array.isArray(file) ? {} : file.defaults;
  const aliases = aliasMap(Array.isArray(file) ? [] : (file.w ?? []));

  const prepared = entries.map((e): Prepared => {
    const type = e.y ? (TYPE_FROM_CODE[e.y] ?? null) : null;
    const mask = e.s ?? (e.y ? defaults[e.y] : undefined) ?? 0;
    const fnb = e.n && type ? nepaliBase(e.n, type) : normalise(e.n);
    const an = [...(e.a ?? []), ...(e.l ? [e.l] : [])];
    const fa = an.map((a) => normalise(splitType(normalise(a)).rest));
    return {
      e,
      type,
      sections: new Set(sectionIds.filter((_, i) => mask & (1 << i))),
      ft: normalise(e.t),
      fk: compact(e.t),
      fn: normalise(e.n),
      fnk: compact(e.n),
      fnb,
      fnbk: fnb.replace(/ /g, ""),
      fa,
      fak: fa.map((a) => a.replace(/ /g, "")),
      an,
      fc: normalise(e.c),
    };
  });

  const measures: Measure[] = [
    ...prepared
      .filter((p) => p.e.k === "indicator" || p.e.k === "topic")
      .map((p): Measure => ({
        label: p.e.t,
        ft: p.ft,
        fk: p.fk,
        fn: p.fn,
        fnk: p.fnk,
        section: p.e.x ?? null,
        href: p.e.h,
        levels: p.e.k === "indicator" ? (p.e.v ?? "") : null,
        kind: p.e.k as "indicator" | "topic",
      })),
    ...SECTIONS.map((s): Measure => ({
      label: s.label,
      ft: normalise(s.label),
      fk: compact(s.label),
      fn: "",
      fnk: "",
      section: s.id,
      href: null,
      levels: null,
      kind: "section",
    })),
  ];

  return { entries: prepared, measures, aliases };
}

/* ------------------------------------------------------------------ results */

export type Result = {
  key: string;
  kind: Kind | "section" | "compare" | "elsewhere" | "unavailable";
  href: string;
  title: string;
  /** Nepali name, shown after the title with lang="ne" */
  titleNe: string | null;
  /** The label at the right: place type, kind, or what the result does */
  badge: string;
  /** Second line: parents, topic, publisher, or an explanation */
  sub: string;
  /** Lower is better; used for ties and ambiguity */
  score: number;
};

export type Outcome = {
  results: Result[];
  /** Several results tie at the top on an exact name: do not act on Enter. */
  ambiguous: boolean;
  /** Something to say above the results, e.g. a side of "vs" not found. */
  note: string | null;
};

const EMPTY: Outcome = { results: [], ambiguous: false, note: null };

/** "Humla District, Karnali Province" from the index's "Humla, Karnali". */
export function parentLine(p: Prepared): string {
  const parts = p.e.c ? p.e.c.split(", ") : [];
  if (p.type === "district" && parts[0]) return `${parts[0]} Province`;
  if (parts.length === 2) return `${parts[0]} District, ${parts[1]} Province`;
  if (p.type === "province") return "Nepal";
  return "";
}

function placeResult(
  p: Prepared,
  score: number,
  alias: string | null,
  near = false,
): Result {
  const parents = parentLine(p);
  return {
    key: `place:${p.e.h}`,
    kind: "place",
    href: p.e.h,
    title: p.e.t,
    titleNe: p.e.n,
    badge: TYPE_LABEL[p.type ?? ""] ?? KIND_LABEL.place,
    // The spelling the reader typed is named, so a match on "Chitwan" that
    // shows "Chitawan" explains itself instead of looking like a mistake.
    sub: [near ? "Similar spelling" : "", alias ? `Also written ${alias}` : "", parents]
      .filter(Boolean)
      .join(" · "),
    score,
  };
}

function entryResult(
  p: Prepared,
  score: number,
  alias: string | null,
  near = false,
): Result {
  if (p.e.k === "place") return placeResult(p, score, alias, near);
  return {
    key: `${p.e.k}:${p.e.h}:${p.e.t}`,
    kind: p.e.k,
    href: p.e.h,
    title: p.e.t,
    titleNe: p.e.n,
    badge: KIND_LABEL[p.e.k],
    sub: p.e.c,
    score,
  };
}

/* ------------------------------------------------------------------ scoring */

type Match = { tier: number; alias: string | null };

/** How well a place's own names match `text` (normalised, type word removed). */
function placeNameTier(p: Prepared, text: string): Match | null {
  const tk = text.replace(/ /g, "");
  if (!tk) return null;
  if (tk === p.fk || tk === p.fnk || tk === p.fnbk) return { tier: 0, alias: null };
  const ai = p.fak.indexOf(tk);
  if (ai >= 0) return { tier: 1, alias: p.an[ai] };

  // Name and parent: "Madi Chitawan", "Kathmandu Bagmati".
  const words = text.split(" ");
  if (words.length > 1 && p.fc) {
    for (let j = 1; j < words.length; j++) {
      const name = words.slice(0, j).join("");
      const parent = words.slice(j).join(" ");
      const nameHit =
        name === p.fk || name === p.fnbk || name === p.fnk || p.fak.includes(name);
      if (nameHit && ` ${p.fc} `.includes(` ${parent} `))
        return { tier: 2, alias: null };
    }
  }

  if (p.ft.startsWith(text) || p.fn.startsWith(text) || p.fnb.startsWith(text))
    return { tier: 3, alias: null };
  const ap = p.fa.findIndex((a) => a.startsWith(text));
  if (ap >= 0) return { tier: 4, alias: p.an[ap] };
  // Word-boundary match beats a mid-word one: "east" should find
  // "Nawalparasi East" before "Easternmost".
  if (p.ft.includes(` ${text}`) || p.fn.includes(` ${text}`))
    return { tier: 5, alias: null };
  if (p.ft.includes(text) || p.fn.includes(text) || p.fk.includes(tk))
    return { tier: 6, alias: null };
  return null;
}

function otherTier(p: Prepared, text: string): number | null {
  const tk = text.replace(/ /g, "");
  if (!tk) return null;
  if (tk === p.fk || (p.fnk && tk === p.fnk)) return 0;
  // The short label used on place profiles is a search term, not a place alias.
  if (
    p.e.h === "/indicators/local-government-expenditure/" &&
    ("local spending".startsWith(text) || "spending".startsWith(text))
  ) {
    return text === "local spending" || text === "spending" ? 1 : 3;
  }
  if (p.ft.startsWith(text) || p.fn.startsWith(text)) return 3;
  if (p.ft.includes(` ${text}`) || p.fn.includes(` ${text}`)) return 5;
  if (p.ft.includes(text) || p.fn.includes(text)) return 6;
  return null;
}

/** Penalty for a place whose type contradicts a type word in the query. */
const WRONG_TYPE = 50;

type Scored = {
  p: Prepared;
  score: number;
  tier: number;
  alias: string | null;
  /** Found by spelling distance, not by any name as written. */
  near?: boolean;
  /** Position in an everyday word's list of pages, for breaking a tie. */
  ao?: number;
};

/** A page named by an everyday word ranks with a prefix match. */
const ALIAS_TIER = 3;
/** The best tier that stops the near-spelling fallback from running. */
const PREFIX_TIER = 4;
/** Near spellings rank above a bare substring, below every real prefix. */
const NEAR_TIER = 4.5;

/**
 * Optimal-string-alignment distance (Damerau-Levenshtein where a swapped pair
 * of adjacent letters counts once), giving up above `max`. Works on code
 * points, so a Devanagari vowel sign is one edit like a Latin letter.
 */
export function editDistance(a: string, b: string, max: number): number {
  const s = Array.from(a);
  const t = Array.from(b);
  if (Math.abs(s.length - t.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1])
        d = Math.min(d, prev2[j - 2] + 1);
      cur[j] = d;
      if (d < rowMin) rowMin = d;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[t.length];
}

/** Edits allowed for a query of this many letters: none below five. */
export function nearBudget(text: string): number {
  const n = Array.from(text).length;
  return n < 5 ? 0 : n <= 8 ? 1 : 2;
}

/** The closest of a place's own names to `text`, if within budget. */
function nearName(
  p: Prepared,
  text: string,
): { d: number; alias: string | null } | null {
  const tk = text.replace(/ /g, "");
  const max = nearBudget(tk);
  if (!max) return null;
  let best: { d: number; alias: string | null } | null = null;
  const own = [p.fk, p.fnk, p.fnbk].filter(Boolean);
  for (const name of own) {
    const d = editDistance(tk, name, max);
    if (d <= max && (!best || d < best.d)) best = { d, alias: null };
  }
  p.fak.forEach((name, i) => {
    const d = editDistance(tk, name, max);
    if (d <= max && (!best || d < best.d)) best = { d, alias: p.an[i] };
  });
  return best;
}

function scoreAll(index: SearchIndex, q: string, near = true): Scored[] {
  const { rest, type } = splitType(q);
  const aliased = aliasLookup(index.aliases, q);
  const out: Scored[] = [];
  for (const p of index.entries) {
    const found: { best: Scored | null } = { best: null };
    const ai = p.e.k === "place" ? -1 : aliased.indexOf(p.e.h);
    const ao = ai >= 0 ? ai : undefined;
    const consider = (tier: number, alias: string | null, penalty = 0) => {
      const score = tier * 10 + KIND_RANK[p.e.k] + penalty;
      if (!found.best || score < found.best.score)
        found.best = { p, score, tier, alias, ao };
    };
    if (p.e.k === "place") {
      const full = placeNameTier(p, q);
      if (full) consider(full.tier, full.alias);
      if (type) {
        const typed = placeNameTier(p, rest);
        if (typed) consider(typed.tier, typed.alias, p.type === type ? -1 : WRONG_TYPE);
      }
      if (!found.best && p.fc.includes(q)) consider(8, null);
    } else {
      const tier = otherTier(p, q);
      if (tier !== null) consider(tier, null);
      else if (p.fc.includes(q)) consider(8, null);
      // Table order breaks the tie between pages one word stands for, and
      // between pages whose titles all start with it: "inflation" begins three
      // titles, and the word's table puts the latest monthly figure first.
      if (ai >= 0) consider(ALIAS_TIER + ai / 100, null);
    }
    if (found.best) out.push(found.best);
  }

  // Near spellings, only when nothing matched exactly or as a prefix.
  if (near && !out.some((s) => s.tier <= PREFIX_TIER)) {
    const seen = new Map(out.map((s, i) => [s.p, i]));
    for (const p of index.entries) {
      if (p.e.k !== "place") continue;
      const hit = type ? nearName(p, rest) : nearName(p, q);
      if (!hit) continue;
      const penalty = type ? (p.type === type ? -1 : WRONG_TYPE) : 0;
      const tier = NEAR_TIER + (hit.d - 1) / 5;
      const score = tier * 10 + KIND_RANK.place + penalty;
      const scored: Scored = { p, score, tier, alias: hit.alias, near: true };
      const at = seen.get(p);
      if (at === undefined) out.push(scored);
      else if (score < out[at].score) out[at] = scored;
    }
  }
  return out.sort(compareScored);
}

function compareScored(a: Scored, b: Scored): number {
  return (
    a.score - b.score ||
    (a.ao ?? 99) - (b.ao ?? 99) ||
    (TYPE_ORDER[a.p.type ?? ""] ?? 9) - (TYPE_ORDER[b.p.type ?? ""] ?? 9) ||
    a.p.e.t.length - b.p.e.t.length ||
    a.p.e.t.localeCompare(b.p.e.t) ||
    a.p.e.c.localeCompare(b.p.e.c)
  );
}

/**
 * Places matching a query, best first, for a picker that offers only places
 * (/compare/). Same tiers, type words, parents and aliases as site search.
 * `exact` is true when the best match is a single place named outright, so a
 * picker can act on Enter without guessing between namesakes.
 */
export function rankPlaces(
  index: SearchIndex,
  raw: string,
): { matches: { place: Prepared; alias: string | null }[]; exact: boolean } {
  const q = normalise(raw);
  if (!q) return { matches: [], exact: false };
  // Near spellings are offered here too, but never count as exact.
  const scored = scoreAll(index, q).filter((s) => s.p.e.k === "place");
  const top = scored[0];
  const exact =
    !!top &&
    top.tier <= EXACT_TIER &&
    top.score < WRONG_TYPE &&
    (scored.length === 1 || scored[1].score !== top.score);
  return { matches: scored.map((s) => ({ place: s.p, alias: s.alias })), exact };
}

/** Exact-name tiers: a tie among these is a real ambiguity. */
const EXACT_TIER = 2;

/**
 * The places a fragment of a query names outright: by exact name, a published
 * alternative spelling, or name and parent, honouring a type word. Returns
 * every place tied for the best score, so "Kathmandu" gives two.
 */
export function resolvePlaces(index: SearchIndex, text: string): Prepared[] {
  const q = normalise(text);
  if (!q) return [];
  // Names only as written: a comparison or a measure answer is never built on
  // a spelling the reader did not type.
  const scored = scoreAll(index, q, false).filter(
    (s) => s.p.e.k === "place" && s.tier <= EXACT_TIER && s.score < WRONG_TYPE,
  );
  if (!scored.length) return [];
  const best = scored[0].score;
  return scored.filter((s) => s.score === best).map((s) => s.p);
}

/* ------------------------------------------------------------------ measures */

function measureTier(m: Measure, text: string): number | null {
  const tk = text.replace(/ /g, "");
  if (tk.length < 3) return null;
  if (tk === m.fk || (m.fnk && tk === m.fnk)) return 0;
  // Whole leading words: "literacy" is the start of "literacy rate".
  if (m.ft.startsWith(`${text} `) || (m.fn && m.fn.startsWith(`${text} `))) return 1;
  if (tk.length >= 4 && (m.ft.startsWith(text) || (m.fn && m.fn.startsWith(text))))
    return 2;
  if (
    tk.length >= 4 &&
    (m.ft.includes(` ${text}`) || (m.fn && m.fn.includes(` ${text}`)))
  )
    return 3;
  return null;
}

// Wording used in the profile summaries, including the shorter mobile labels.
const profileTerms = new Map([
  ["population demographics", "population"],
  ["population and demographics", "population"],
  ["piped water", "drinking water"],
  ["members abroad", "abroad"],
  ["household members abroad", "abroad"],
  ["household members living abroad", "abroad"],
  ["employment", "work"],
  ["usually employed", "work"],
]);

/**
 * Measures a fragment names, best match first. All matching tiers are kept:
 * "abroad" is the Abroad section's label exactly, and also a word in "Absent
 * population living abroad", which is what answers it where a place's page has
 * no Abroad section.
 */
function matchMeasures(index: SearchIndex, text: string): Measure[] {
  const name = normalise(text);
  const q = profileTerms.get(name) ?? name;
  // Indicators answer more precisely than a topic, and a topic more than a
  // bare section label, when they match equally well.
  const order = { indicator: 0, topic: 1, section: 2 };
  // An everyday word ("electricity") names its pages in table order, ahead of
  // anything its letters merely contain -- but behind a measure it names
  // exactly, so "budget" is still the Budget section.
  const aliased = aliasLookup(index.aliases, q)
    .map((h) => index.measures.find((m) => m.href === h))
    .filter((m): m is Measure => !!m);
  const matched = index.measures
    .map((m) => ({ m, tier: measureTier(m, q) }))
    .filter((x): x is { m: Measure; tier: number } => x.tier !== null)
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        order[a.m.kind] - order[b.m.kind] ||
        a.m.ft.length - b.m.ft.length,
    );
  const exact = matched.filter((x) => x.tier === 0).map((x) => x.m);
  const first = [...exact, ...aliased.filter((m) => !exact.includes(m))];
  return [...first, ...matched.map((x) => x.m).filter((m) => !first.includes(m))];
}

const LEVEL_OF: Record<string, string> = {
  country: "n",
  province: "p",
  district: "d",
  metropolitan: "l",
  sub_metropolitan: "l",
  municipality: "l",
  rural_municipality: "l",
};

/** "Nepal as a whole", "Nepal and its provinces", … from an indicator's levels. */
export function coverageText(levels: string): string {
  const words: Record<string, string> = {
    p: "provinces",
    d: "districts",
    l: "local governments",
  };
  const below = levels
    .split("")
    .filter((l) => l !== "n")
    .map((l) => words[l])
    .filter(Boolean);
  if (!below.length)
    return levels.includes("n") ? "Nepal as a whole" : "no single place";
  const list =
    below.length === 1
      ? below[0]
      : `${below.slice(0, -1).join(", ")} and ${below.at(-1)}`;
  return levels.includes("n") ? `Nepal and its ${list}` : list;
}

function sectionLabel(id: string): string {
  return SECTIONS.find((s) => s.id === id)?.label ?? id;
}

function hrefWithHash(href: string, id: string): string {
  return `${href.split("#")[0]}#${id}`;
}

/** "Kathmandu (District)": a name that cannot be mistaken for its namesake. */
function qualified(p: Prepared): string {
  return `${p.type === "country" ? "Nepal" : p.e.t} (${TYPE_LABEL[p.type ?? ""] ?? "Place"})`;
}

/**
 * The answer for one place and the measures that matched, best first.
 *
 * `qualify` names the place with its type, for when the query named several
 * places at once and the answers would otherwise read identically.
 */
function answerFor(
  p: Prepared,
  measures: Measure[],
  score: number,
  qualify: boolean,
): Result {
  const place = p.type === "country" ? "Nepal" : p.e.t;
  const name = qualify ? qualified(p) : place;
  const where = parentLine(p);
  const typeLabel = TYPE_LABEL[p.type ?? ""] ?? "Place";
  const identity = [typeLabel, where].filter(Boolean).join(" · ");
  // Two rural municipalities called Bagmati share a qualified name too; only
  // their parents tell them apart.
  const lead = (text: string) => (qualify && where ? `${where} · ${text}` : text);

  // 1. A section of this place's own page that is about the measure.
  const onPage = measures.find((m) => m.section && p.sections.has(m.section));
  if (onPage) {
    const section = sectionLabel(onPage.section!);
    // The Nepal profile lives at /np/; the search index keeps "/" as Nepal's
    // destination, which is the homepage and has no sections.
    const base = p.type === "country" ? "/np/" : p.e.h;
    return {
      key: `section:${p.e.h}:${onPage.section}`,
      kind: "section",
      href: hrefWithHash(base, onPage.section!),
      title: `${onPage.label} · ${name}`,
      titleNe: null,
      badge: `${section} section`,
      sub: identity,
      score,
    };
  }

  // 2. Published at this level, but drawn on its indicator page only.
  const level = LEVEL_OF[p.type ?? ""];
  const elsewhere = measures.find(
    (m) => m.kind === "indicator" && m.levels && level && m.levels.includes(level),
  );
  if (elsewhere) {
    return {
      key: `elsewhere:${p.e.h}:${elsewhere.href}`,
      kind: "elsewhere",
      href: elsewhere.href!,
      title: `${elsewhere.label} · ${name}`,
      titleNe: null,
      badge: "Indicator",
      sub: lead(
        `Not on ${place}’s page; the indicator page covers ${coverageText(elsewhere.levels!)}`,
      ),
      score,
    };
  }

  // 3. Not published for this place. Say so, and point at what exists.
  const m = measures[0];
  if (m.kind === "indicator") {
    return {
      key: `unavailable:${p.e.h}:${m.href}`,
      kind: "unavailable",
      href: m.href!,
      title: `${m.label} is not published for ${name}`,
      titleNe: null,
      badge: "National figure",
      sub: lead(
        `Published for ${coverageText(m.levels ?? "")} · see the national figure`,
      ),
      score,
    };
  }
  // A topic or section label: the claim is only about this place's page,
  // because a topic may still have a figure here under another section.
  return {
    key: `unavailable:${p.e.h}:${m.label}`,
    kind: "unavailable",
    href: m.href ?? p.e.h,
    title: `${name}’s page has no ${m.label} section`,
    titleNe: null,
    badge: "Not on this page",
    sub: m.href ? lead(`See the ${m.label} topic for what is published`) : identity,
    score,
  };
}

/* ------------------------------------------------------------------ queries */

/** " vs ", " vs. ", " versus ", " v " -- split on the reader's own text, so a
 *  side that is not found can be quoted back as they typed it. */
const VS = /\s(?:vs|versus|v)\.?\s/i;

/** /compare/'s identifier for a place: its path below /np/, or "nepal". */
export function comparePath(p: Prepared): string {
  if (p.type === "country") return "nepal";
  return p.e.h.replace(/^\/np\//, "").replace(/\/$/, "");
}

function compareQuery(index: SearchIndex, raw: string): Outcome | null {
  const text = ` ${raw.trim()} `;
  if (!VS.test(text)) return null;
  const sides = text
    .split(VS)
    .map((s) => s.trim())
    .filter((s) => normalise(s));
  if (sides.length < 2) return null;
  if (sides.length > 5) {
    return { ...EMPTY, note: "A comparison takes two to five places." };
  }
  const resolved = sides.map((s) => resolvePlaces(index, s));
  const missing = sides.filter((_, i) => !resolved[i].length);
  if (missing.length) {
    return {
      ...EMPTY,
      note: `No place called “${missing.join("” or “")}” to compare. Check the spelling, or add places on the comparison page.`,
    };
  }

  // Every combination of the candidates, at most six, coarsest first.
  let combos: Prepared[][] = [[]];
  for (const options of resolved) {
    combos = combos.flatMap((c) => options.map((o) => [...c, o]));
    if (combos.length > 24) combos = combos.slice(0, 24);
  }
  combos = combos.filter((c) => new Set(c.map((p) => p.e.h)).size === c.length);
  const ambiguous = combos.length > 1;
  const named = qualified;
  const results = combos.slice(0, 6).map((c, i): Result => ({
    key: `compare:${c.map(comparePath).join(",")}`,
    kind: "compare",
    href: `/compare/?p=${c.map(comparePath).join(",")}`,
    title: `Compare ${c.length === 2 ? `${named(c[0])} and ${named(c[1])}` : c.map(named).join(", ")}`,
    titleNe: null,
    badge: "Compare",
    sub: c
      .map((p) => parentLine(p))
      .filter(Boolean)
      .join(" · "),
    score: i,
  }));
  return {
    results,
    ambiguous,
    note: ambiguous
      ? "More than one place has that name. Choose the comparison you mean."
      : null,
  };
}

function measureQuery(index: SearchIndex, q: string): Outcome | null {
  const words = q.split(" ");
  if (words.length < 2) return null;
  // A query that is a place's full name is that place, even if its last word
  // happens to be a measure.
  if (resolvePlaces(index, q).length) return null;

  type Split = { places: Prepared[]; measures: Measure[]; rank: number };
  let best: Split | null = null;
  for (let i = 1; i < words.length; i++) {
    const head = words.slice(0, i).join(" ");
    const tail = words.slice(i).join(" ");
    for (const [placeText, measureText] of [
      [head, tail],
      [tail, head],
    ]) {
      const places = resolvePlaces(index, placeText);
      if (!places.length) continue;
      const measures = matchMeasures(index, measureText);
      if (!measures.length) continue;
      // Prefer the split that leaves the longest place name standing.
      const rank = -placeText.length;
      if (!best || rank < best.rank) best = { places, measures, rank };
    }
  }
  if (!best) return null;
  const places = best.places.slice(0, 4);
  const answers = places.map((p, i) =>
    answerFor(p, best!.measures, i, places.length > 1),
  );
  // The place pages themselves follow, for a reader who wanted the place.
  const pages = places.map((p, i) => placeResult(p, 100 + i, null));
  return {
    results: [...answers, ...pages],
    ambiguous: places.length > 1,
    note:
      places.length > 1
        ? "More than one place has that name. Choose the one you mean."
        : null,
  };
}

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** "Budhanilkhantha ward 3", "ward 3 Budhanilkhantha", "… वडा नं ३". */
const WARD_AFTER = /^(.+?) (?:ward|वडा)(?: no| नं)? ([0-9०-९]+)$/;
const WARD_BEFORE = /^(?:ward|वडा)(?: no| नं)? ([0-9०-९]+) (?:of |in )?(.+)$/;

/**
 * A local government and one of its wards: the answer is its Wards section,
 * which has a row for every ward. There are no ward pages, so nothing is
 * offered for a ward the table does not list.
 *
 * Unlike a measure answer, a near spelling of the place is accepted here, and
 * said so: ward questions come from people who live there, and the official
 * romanisation ("Budhanilkhantha") is often not the one they type.
 */
function wardQuery(index: SearchIndex, q: string): Outcome | null {
  const after = WARD_AFTER.exec(q);
  const before = after ? null : WARD_BEFORE.exec(q);
  if (!after && !before) return null;
  const placeText = after ? after[1] : before![2];
  const digits = after ? after[2] : before![1];
  const ward = Number(
    digits.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d))),
  );

  let places = resolvePlaces(index, placeText).filter((p) => p.e.r);
  let near = false;
  if (!places.length) {
    const scored = scoreAll(index, normalise(placeText)).filter(
      (s) => s.p.e.r && s.near && s.score < WRONG_TYPE,
    );
    if (!scored.length) return null;
    places = scored.filter((s) => s.score === scored[0].score).map((s) => s.p);
    near = true;
  }
  places = places.slice(0, 4);
  const qualify = places.length > 1;
  const answers = places.map((p, i): Result => {
    const name = qualify ? qualified(p) : p.e.t;
    const wards = p.e.r!;
    const where = [near ? "Similar spelling" : "", parentLine(p)].filter(Boolean);
    const has = ward >= 1 && ward <= wards;
    return {
      key: `wards:${p.e.h}:${ward}`,
      kind: has ? "section" : "unavailable",
      href: `${p.e.h}#wards`,
      title: has ? `Ward ${ward} · ${name}` : `${name} has no Ward ${ward}`,
      titleNe: null,
      badge: "Wards section",
      sub: [has ? `One of ${wards} wards` : `Its wards are 1 to ${wards}`, ...where]
        .filter(Boolean)
        .join(" · "),
      score: i,
    };
  });
  const pages = places.map((p, i) => placeResult(p, 100 + i, null, near));
  return {
    results: [...answers, ...pages],
    ambiguous: places.length > 1,
    note: near
      ? `No local government has that name. Showing the closest spelling, ${places[0].e.t}.`
      : places.length > 1
        ? "More than one place has that name. Choose the one you mean."
        : null,
  };
}

/** "district poverty", "poverty by district", "province gdp". */
const LEVEL_BEFORE = /^(district|province)s? (.+)$/;
const LEVEL_AFTER = /^(.+?) (?:by|per|in each|for each|across) (district|province)s?$/;
const LEVEL_PLURAL = /^(.+?) (district|province)s$/;

/**
 * A measure asked for across a level of government rather than for one
 * place. The indicator page is where every district or province is drawn,
 * so that is the answer when the indicator reaches that level.
 */
function levelQuery(index: SearchIndex, q: string): Outcome | null {
  const m = LEVEL_BEFORE.exec(q) ?? LEVEL_AFTER.exec(q) ?? LEVEL_PLURAL.exec(q);
  if (!m) return null;
  const [level, text] = LEVEL_BEFORE.test(q) ? [m[1], m[2]] : [m[2], m[1]];
  // A place whose name ends in the word ("… district") is not a measure.
  if (resolvePlaces(index, q).length) return null;
  const measures = matchMeasures(index, text).filter((x) => x.kind === "indicator");
  if (!measures.length) return null;
  const letter = level === "district" ? "d" : "p";
  const noun = level === "district" ? "district" : "province";
  const hit = measures.find((x) => x.levels?.includes(letter));
  const page = (x: Measure) => index.entries.find((p) => p.e.h === x.href);
  if (hit) {
    return {
      ambiguous: false,
      note: null,
      results: [
        {
          ...entryResult(page(hit)!, 0, null),
          title: `${hit.label} by ${noun}`,
          sub: `Published for ${coverageText(hit.levels!)}`,
        },
      ],
    };
  }
  const first = measures[0];
  return {
    ambiguous: false,
    note: null,
    results: [
      {
        key: `unavailable:${noun}:${first.href}`,
        kind: "unavailable",
        href: first.href!,
        title: `${first.label} is not published by ${noun}`,
        titleNe: null,
        badge: "National figure",
        sub: `Published for ${coverageText(first.levels ?? "")}`,
        score: 0,
      },
    ],
  };
}

/**
 * Everything the search box shows for a query.
 *
 * Returns no results for an empty query. Never invents a place, a spelling or
 * a value: every result points at a page the site builds.
 */
export function search(index: SearchIndex, raw: string): Outcome {
  // Translate only known question forms. The normal resolver still decides
  // what is published and whether the reader must choose between namesakes.
  const query = normalise(raw);
  const compareText = query
    .replace(/^compare (.+?) (?:and|with|to) (.+)$/, "$1 vs $2")
    .replace(/^(.+?) र (.+?)\s*को तुलना(?: गर्नुहोस्)?$/, "$1 vs $2");
  const q = query
    .replace(
      /^(?:what is |show me )?(?:the )?(population|literacy rate|literacy|budget|households) (?:of|in|for) (.+)$/,
      "$1 $2",
    )
    .replace(/^how many households (?:are there )?in (.+)$/, "households $1")
    .replace(/^how many (?:people live|people are there) in (.+)$/, "population $1")
    .replace(/^(.+?)\s*को जनसंख्या(?: कति छ)?$/, "$1 population")
    .replace(/^(.+?)\s*को साक्षरता(?: दर)?(?: कति छ)?$/, "$1 literacy rate");

  if (!q) return EMPTY;

  const compare = compareQuery(index, compareText !== query ? compareText : raw);
  if (compare) return compare;

  const ranking =
    /^which district has (?:the )?(?:highest|lowest) (literacy rate|population)$/.exec(
      q,
    );
  if (ranking) {
    const path =
      ranking[1] === "population"
        ? "/indicators/population/"
        : "/indicators/literacy-rate/";
    const hit = index.entries.find((p) => p.e.h === path);
    if (hit)
      return {
        ambiguous: false,
        note: null,
        results: [
          {
            ...entryResult(hit, 0, null),
            href: path + "#districts",
            title: hit.e.t + " by district",
            sub: "Highest and lowest values, map and district rankings",
          },
        ],
      };
  }
  const wards = wardQuery(index, q);
  if (wards) return wards;

  const level = levelQuery(index, q);
  const measure = level ?? measureQuery(index, q);

  const scored = scoreAll(index, q);
  const listed: Result[] = scored.map((s) =>
    entryResult(s.p, s.score, s.alias, s.near),
  );

  if (measure) {
    const seen = new Set(measure.results.map((r) => r.key));
    return {
      ...measure,
      results: [...measure.results, ...listed.filter((r) => !seen.has(r.key))].slice(
        0,
        MAX_RESULTS,
      ),
    };
  }

  const results = listed.slice(0, MAX_RESULTS);
  const top = scored[0];
  const tied = top ? scored.filter((s) => s.score === top.score) : [];

  // A near spelling is a suggestion: say so, and if two places are equally
  // near, ask rather than pick one.
  if (top?.near) {
    const ambiguous = tied.length > 1;
    return {
      results,
      ambiguous,
      note: ambiguous
        ? `No place is called “${raw.trim()}”. ${tied.length} places have a similar name; choose the one you mean.`
        : `No place is called “${raw.trim()}”. Showing the closest spelling.`,
    };
  }

  const ambiguous = !!top && top.tier <= EXACT_TIER && tied.length > 1;
  return {
    results,
    ambiguous,
    note: ambiguous
      ? tied.every((s) => s.p.e.k === "place")
        ? `${tied.length} places are called ${top.p.e.t}. Choose the one you mean.`
        : `${tied.length} results match “${raw.trim()}”. Choose the one you mean.`
      : null,
  };
}

/** Exposed for tests: the same folding the index builders use. */
export { fold, normalise };
