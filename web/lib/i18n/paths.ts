import type { Locale } from "./locale";

/** The same page in the given edition: /np/bagmati/ or /ne/np/bagmati/. */
export function localeHref(href: string, locale: Locale): string {
  return locale === "ne" && href.startsWith("/") ? `/ne${href}` : href;
}

/** The English page for a Nepali-edition path, and back. */
export function otherEdition(path: string, locale: Locale): string {
  return locale === "ne" ? path.replace(/^\/ne(?=\/)/, "") : `/ne${path}`;
}

/**
 * A name in the edition's language. ADR-0010: where no Nepali name is
 * published, the English one is shown and marked, never transliterated.
 */
export function nameIn(
  p: { name_en: string; name_ne: string | null },
  locale: Locale,
): string {
  return locale === "ne" ? (p.name_ne ?? p.name_en) : p.name_en;
}
