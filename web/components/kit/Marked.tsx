import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/locale";

/* A run of Latin words: "Pariwartan", "Koshi Tappu". */
const RUN = /[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*)*/g;

/**
 * A Nepali sentence with any English inside it marked `lang="en"`.
 *
 * ADR-0012 shows a place with no published Nepali name in English rather
 * than transliterating it, and that name then lands mid-sentence: "रोल्पा
 * जिल्लाका १० स्थानीय तहमध्ये Pariwartan कहाँ छ।" Without the span a screen
 * reader reads the English word with a Nepali voice. On the English edition
 * the text is returned untouched.
 */
export function marked(text: string, locale: Locale): ReactNode {
  if (locale !== "ne" || !/[A-Za-z]/.test(text)) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(RUN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <span key={at} lang="en">
        {m[0]}
      </span>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
