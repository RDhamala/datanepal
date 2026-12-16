/**
 * Lookups for the two editions. See lib/i18n/dict.ts for the strings and the
 * rules, and ADR-0012 for why there is no fallback to English.
 */

import { PHRASES, STRINGS, type PhraseKey, type StringKey } from "./dict";
import type { Locale } from "./locale";

export type { Locale } from "./locale";
export { LOCALES } from "./locale";
export { numbersFor, toDevanagariDigits, type Numbers } from "./numbers";
export type { PhraseKey, StringKey } from "./dict";

/** One interface string in one edition. */
export function t(locale: Locale, key: StringKey): string {
  return STRINGS[key][locale];
}

/** A computed sentence. Numbers in `args` must already be formatted for `locale`. */
export function say<K extends PhraseKey>(
  locale: Locale,
  key: K,
  ...args: Parameters<(typeof PHRASES)[K]["en"]>
): string {
  const fn = PHRASES[key][locale] as (...a: unknown[]) => string;
  return fn(...args);
}

/** Bound to one edition, for a page or component that renders in one language. */
export function i18n(locale: Locale) {
  return {
    locale,
    t: (key: StringKey) => t(locale, key),
    say: <K extends PhraseKey>(
      key: K,
      ...args: Parameters<(typeof PHRASES)[K]["en"]>
    ) => say(locale, key, ...args),
    /** `lang` and the `.ne` class for this edition's text, as lib/lang does for data. */
    attrs: locale === "ne" ? { lang: "ne", className: "ne" } : {},
  };
}

/**
 * How far the Nepali edition is from launch. ADR-0012: until every entry is
 * reviewed, the Nepali tree is noindex, out of the sitemap and unlinked.
 */
export function reviewStatus() {
  const entries = [...Object.values(STRINGS), ...Object.values(PHRASES)];
  const reviewed = entries.filter((e) => e.reviewed).length;
  return { total: entries.length, reviewed, ready: reviewed === entries.length };
}
