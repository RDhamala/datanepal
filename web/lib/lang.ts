const DEVANAGARI = /[ऀ-ॿ]/;
const LATIN = /[A-Za-z]/;

/**
 * `lang` for a string whose script is a property of the data, not the layout.
 *
 * Site chrome knows what script it is in and writes `lang="ne"` literally. Data
 * does not: a party's `name` is Devanagari when the party registered no roman
 * form, and roman when it did, in the same column of the same table. Deciding
 * from the characters is the only rule that stays true as the data changes.
 *
 * Returns undefined for text in the document's own language so it inherits.
 * On a Nepali page (`docLang` "ne") that flips: Latin text is the exception,
 * and is a place with no published Nepali name shown in English (ADR-0010).
 */
export function langOf(
  text: unknown,
  docLang: "en" | "ne" = "en",
): "ne" | "en" | undefined {
  if (typeof text !== "string") return undefined;
  if (DEVANAGARI.test(text)) return docLang === "ne" ? undefined : "ne";
  return docLang === "ne" && LATIN.test(text) ? "en" : undefined;
}

/**
 * `lang` and the `.ne` font class for a data string, decided once.
 *
 * They are two halves of the same fact and were written separately for a year,
 * which is how a dozen call sites ended up with one and not the other. Spread
 * the result onto the element instead of writing either by hand.
 */
export function scriptAttrs(
  text: unknown,
  className = "",
  docLang: "en" | "ne" = "en",
) {
  const lang = langOf(text, docLang);
  return { lang, className: lang === "ne" ? `ne ${className}`.trim() : className };
}
