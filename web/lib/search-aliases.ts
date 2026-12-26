/*
  Everyday words for what the site publishes under an official name.

  The 21 December 2026 pre-launch audit (F12) watched naive readers type
  "voter" and get nothing, although the House of Representatives results are
  published, and type "electricity" and get only the national World Bank
  series, although the census counts households lit by electricity in every
  district and local government. The site's titles are the publishers' own
  ("Households by main source of lighting"); the words people search with are
  not.

  Each entry maps a reader's word to pages the site already builds, in the
  order a reader asking that word most likely wants them. A target is a page,
  never a value, and every href is held against the shipped search index by
  search-match.test.ts, so renaming an indicator fails the tests instead of
  quietly pointing a word at nothing.

  Words are matched whole, after the same normalisation as everything else in
  search, and a trailing plural "s" is tried off. Most are English, as the site
  is (ADR-0014), and the Nepali names of indicators already match as published.
  A few reviewed everyday Nepali words are here too, in Devanagari and in the
  common romanisation ("बिजुली", "bijuli"), because that is what people type for
  electricity, water, schools and prices. They are vocabulary, never names.

  The table ships inside public/search-index.json (build-search-index.mjs),
  which search fetches on first use, not in the page's own JavaScript: every
  dataset's words used to grow the homepage bundle, which sits at its budget.
  Words that lead to several datasets' pages are in search-words.json, in the
  order a reader most likely wants them (the census lighting indicator before
  the World Bank's, because it is the one every place page draws); a dataset's
  own words are in web/datasets/<name>/site.json. This module is the whole
  table for tests; search itself reads it from the index.

  This table is about vocabulary, not place names. Place names are never
  aliased here; a place's alternative spellings come only from sources that
  publish them (publishedAliases in search-normalize.mjs).
*/

import datasetWords from "../generated/aliases.json";
import { aliasMap, aliasLookup } from "./search-match";
import shared from "./search-words.json";

/** Every word and the pages it names, as the index ships it. */
export const ALIAS_TABLE: [string[], string[]][] = [
  ...(datasetWords as [string[], string[]][]),
  ...(shared as [string[], string[]][]),
];

const BY_WORD = aliasMap(ALIAS_TABLE);

/** Every word in the table, normalised. Exposed for tests. */
export const ALIAS_WORDS: string[] = [...BY_WORD.keys()];

/** Every page the table points at. Exposed for tests. */
export const ALIAS_TARGETS: string[] = [...new Set(ALIAS_TABLE.flatMap(([, h]) => h))];

/** The pages an everyday word stands for, best first, or [] if it is not one. */
export function aliasHrefs(text: string): string[] {
  return aliasLookup(BY_WORD, text);
}
