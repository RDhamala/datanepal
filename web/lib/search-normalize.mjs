/**
 * Text normalisation shared by both search boxes and the scripts that build
 * their indexes.
 *
 * Plain JavaScript rather than TypeScript because the index builders run under
 * bare `node` before `next build`, with no compiler in front of them, and the
 * whole point of sharing this is that the build and the browser fold text the
 * same way. Types are in search-normalize.d.mts.
 *
 * Everything here is orthographic: case, Unicode composition, punctuation,
 * spacing, invisible joiners, and the one Devanagari nasal spelling that varies
 * between keyboards. Nothing maps Devanagari to Latin or guesses a romanisation.
 * A guessed name is worse than a visible gap (CLAUDE.md), and a search box that
 * guesses is a guessed name served on demand.
 */

/*
  Kathmandu is written काठमाडौँ in our data (candrabindu, U+0901) and काठमाडौं by
  most people typing it (anusvara, U+0902). Both are correct Nepali; both mark
  the same nasalisation. Without folding them, searching the common spelling
  returns nothing for the capital city, which is the kind of failure nobody
  reports -- they just conclude search is broken.

  Zero-width joiners (U+200C, U+200D) are stripped for the same reason: they
  are invisible, they vary between input methods, and they turn an exact match
  into no match. They go before punctuation is turned into spaces, because they
  are format characters and would otherwise split a word in two.
*/
export function fold(s) {
  return String(s ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\u0901/g, "\u0902")
    .replace(/[\u200c\u200d]/g, "");
}

/**
 * Fold, then treat every run of punctuation and space as one space.
 *
 * Letters, combining marks and digits survive in any script, so a virama or a
 * vowel sign is never mistaken for punctuation. "Balan-Bihul", "Balan Bihul"
 * and "balan  bihul" all become "balan bihul"; the danda goes the same way as a
 * full stop.
 */
export function normalise(s) {
  return fold(s)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** Normalised with the spaces taken out too: "BalanBihul" finds "Balan-Bihul". */
export function compact(s) {
  return normalise(s).replace(/ /g, "");
}

/** Reader-facing names for place types, as the rest of the site words them. */
export const TYPE_LABEL = {
  country: "Country",
  province: "Province",
  district: "District",
  metropolitan: "Metropolitan city",
  sub_metropolitan: "Sub-metropolitan city",
  municipality: "Municipality",
  rural_municipality: "Rural municipality",
  protected_area: "Protected area",
};

/*
  One letter per place type in the search index. The full type name on each of
  838 places was 21 KB of a 150 KB file, repeated text a lookup table removes.
*/
export const TYPE_CODE = {
  country: "c",
  province: "p",
  district: "d",
  metropolitan: "m",
  sub_metropolitan: "s",
  municipality: "u",
  rural_municipality: "r",
};
export const TYPE_FROM_CODE = Object.fromEntries(
  Object.entries(TYPE_CODE).map(([type, code]) => [code, type]),
);

/** Coarsest first, so a tie never buries the larger place under the smaller. */
export const TYPE_ORDER = {
  country: 0,
  province: 1,
  district: 2,
  metropolitan: 3,
  sub_metropolitan: 4,
  municipality: 5,
  rural_municipality: 6,
};

/*
  The type words a reader may add to a name to say which level they mean:
  "Kathmandu District", "Kathmandu Metropolitan City", "सिमकोट गाउँपालिका".

  These are read off the *query*, never used to classify a place -- a place's
  type always comes from its P-code-derived place_type (CLAUDE.md: the Nepali
  suffixes nest as substrings and misclassify silently). Matching is on a
  whole trailing word with a space before it, longest phrase first, which is
  what keeps "rural municipality" from being read as "municipality" and
  नगरपालिका from being found inside महानगरपालिका.

  English words are the site's own labels and their common short forms. The
  Nepali words are the suffixes the published Nepali names already carry.
  Romanised Nepali type words ("gaunpalika") are deliberately absent: there is
  no standard spelling to match, and accepting one would be a guess.
*/
const TYPE_WORDS = [
  ["sub metropolitan city", "sub_metropolitan"],
  ["submetropolitan city", "sub_metropolitan"],
  ["sub metropolitan", "sub_metropolitan"],
  ["submetropolitan", "sub_metropolitan"],
  ["sub metro", "sub_metropolitan"],
  ["rural municipality", "rural_municipality"],
  ["metropolitan city", "metropolitan"],
  ["metropolitan", "metropolitan"],
  ["metro city", "metropolitan"],
  ["metro", "metropolitan"],
  ["municipality", "municipality"],
  ["district", "district"],
  ["province", "province"],
  ["country", "country"],
  ["उपमहानगरपालिका", "sub_metropolitan"],
  ["महानगरपालिका", "metropolitan"],
  ["नगरपालिका", "municipality"],
  [fold("गाउँपालिका"), "rural_municipality"],
  ["जिल्ला", "district"],
  ["प्रदेश", "province"],
].sort((a, b) => b[0].length - a[0].length);

/** The Nepali suffix each type's published name carries, if any. */
const NE_SUFFIX = {
  province: "प्रदेश",
  district: "जिल्ला",
  metropolitan: "महानगरपालिका",
  sub_metropolitan: "उपमहानगरपालिका",
  municipality: "नगरपालिका",
  rural_municipality: fold("गाउँपालिका"),
};

/**
 * Split a trailing type word off a normalised query.
 *
 * Returns the remaining text and the type it names, or the query unchanged and
 * `null`. A query that is nothing but a type word ("district") is left alone:
 * the reader is searching for the word, not qualifying a name.
 */
export function splitType(q) {
  for (const [word, type] of TYPE_WORDS) {
    if (q.endsWith(` ${word}`)) {
      const rest = q.slice(0, -word.length - 1).trim();
      if (rest) return { rest, type };
    }
  }
  return { rest: q, type: null };
}

/**
 * A published Nepali name without its own type's suffix, normalised:
 * "सिमकोट गाउँपालिका" for a rural municipality gives "सिमकोट".
 *
 * Only the suffix that matches the place's known type is removed, so this can
 * never reclassify anything; a name without that suffix comes back whole.
 */
export function nepaliBase(nameNe, type) {
  const n = normalise(nameNe);
  const suffix = NE_SUFFIX[type];
  if (suffix && n.endsWith(` ${suffix}`)) return n.slice(0, -suffix.length - 1).trim();
  return n;
}

/**
 * The alternative spellings in place_names worth matching on, per place id.
 *
 * Every alias is a name a source publishes for that place -- the NSO census,
 * OCHA's boundaries, the Election Commission, Wikidata. "Chitwan" finds
 * Chitawan because Wikidata spells it that way, not because anyone decided the
 * two are the same. Nothing is generated: no transliteration, no edit
 * distance, no phonetic folding (CLAUDE.md).
 *
 * A source name that differs from the display name only by case, punctuation,
 * spacing or a type word ("Simkot Rural Municipality"; "दार्चुला" for
 * "दार्चुला जिल्ला") is left out, because the matcher already treats those as
 * the same name and carrying them would only make the indexes heavier.
 *
 * `places` maps place_id to { name_en, name_ne, place_type }; `names` is the
 * place_names table.
 */
export function publishedAliases(places, names) {
  const out = new Map();
  for (const r of names) {
    const p = places.get(r.place_id);
    if (!p || !r.name || (r.lang !== "en" && r.lang !== "ne")) continue;
    const own =
      r.lang === "en"
        ? [compact(p.name_en)]
        : [compact(p.name_ne), compact(nepaliBase(p.name_ne, p.place_type))];
    const n = normalise(r.name);
    const forms = [
      compact(n),
      compact(splitType(n).rest),
      compact(nepaliBase(r.name, p.place_type)),
    ];
    if (forms.some((f) => !f || own.includes(f))) continue;
    const list = out.get(r.place_id) ?? [];
    if (!list.some((a) => compact(a) === forms[0])) list.push(r.name.trim());
    out.set(r.place_id, list);
  }
  return out;
}
