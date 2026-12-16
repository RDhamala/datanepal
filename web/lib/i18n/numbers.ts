/**
 * Numbers for each edition, through one door.
 *
 * English keeps exactly the output lib/format has always produced, so moving a
 * call site onto this module changes nothing on the English site. Nepali is
 * Devanagari digits, lakh and crore grouping (२,९१,६४,५७८) and the compact
 * words हजार, लाख, करोड, अरब, खरब and शंख (२.९ करोड): the output of Intl's
 * ne-NP locale, reproduced here rather than requested from it.
 *
 * Asking Intl was the first version, and it broke hydration. Node ships full
 * ICU, so the static HTML said २.९ करोड; a browser with a slim ICU build has
 * no ne-NP data and quietly falls back to English, so the client re-rendered
 * 29.2M and React threw away the page's markup. The preview browser used for
 * this site's visual review is one such browser. Only the rounding is still
 * Intl's, through en-US, which every ICU build carries; grouping, digits and
 * words are ours, and i18n.test.ts sweeps them against Node's ne-NP so this is
 * a copy of ICU's opinion, not a second one.
 *
 * Years are Gregorian in both editions, written in Devanagari digits on the
 * Nepali one and never grouped: २०२१, not २,०२१.
 */

import { formatCompact, formatNumber, formatWithUnit } from "../format";
import { ordinal as ordinalEn } from "../../components/kit/ordinal";
import type { Unit } from "../types";
import type { Locale } from "./locale";

/* Rounding only: plain Latin digits, no grouping, ICU's half-up on decimals. */
const plainFormats = new Map<string, Intl.NumberFormat>();
function plain(n: number, minDp: number, maxDp: number): string {
  const key = `${minDp}:${maxDp}`;
  let f = plainFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      useGrouping: false,
      minimumFractionDigits: minDp,
      maximumFractionDigits: maxDp,
    });
    plainFormats.set(key, f);
  }
  return f.format(n);
}

/**
 * "-1234567.89" to "-१२,३४,५६७.८९": the last three digits, then pairs.
 * `minWhole` is ICU's minimum grouping: compact figures leave four digits
 * ungrouped (१००० शंख) where plain numbers write १,०००.
 */
function indian(latin: string, minWhole = 4): string {
  const neg = latin.startsWith("-");
  const [whole, frac] = (neg ? latin.slice(1) : latin).split(".");
  const grouped =
    whole.length >= minWhole
      ? `${whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",")},${whole.slice(-3)}`
      : whole;
  return toDevanagariDigits(`${neg ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`);
}

const neInt = (n: number) => indian(plain(n, 0, 0));
const neFixed = (n: number, dp: number) => indian(plain(n, dp, dp));

/* Largest first. Above a शंख ICU keeps counting in शंख: १०० शंख. */
const COMPACT_STEPS: [number, string][] = [
  [13, "शंख"],
  [11, "खरब"],
  [9, "अरब"],
  [7, "करोड"],
  [5, "लाख"],
  [3, "हजार"],
];

/* |n| / 10^k, by moving the decimal point in the string rather than dividing,
   so 99,950 scales to exactly 99.95 and rounds the way ICU rounds it. */
function scaled(abs: number, k: number): number {
  const [whole, frac = ""] = plain(abs, 0, 20).split(".");
  const padded = whole.padStart(k + 1, "0");
  return Number(`${padded.slice(0, -k)}.${padded.slice(-k)}${frac}`);
}

function neCompact(n: number): string {
  const abs = Math.abs(n);
  const sign = (s: string) => (n < 0 ? `-${s}` : s);
  let i = COMPACT_STEPS.findIndex(([k]) => abs >= 10 ** k);
  if (i === -1) {
    const r = plain(abs, 0, 1);
    // 999.96 rounds to 1000, which ICU writes as १ हजार.
    if (Number(r) < 1000) return sign(indian(r));
    i = COMPACT_STEPS.length - 1;
  }
  let r = plain(scaled(abs, COMPACT_STEPS[i][0]), 0, 1);
  // Rounding can carry into the next word: 99,950 is १ लाख, not १०० हजार.
  const up = COMPACT_STEPS[i - 1];
  if (up && Number(r) * 10 ** COMPACT_STEPS[i][0] >= 10 ** up[0]) {
    i -= 1;
    r = plain(scaled(abs, COMPACT_STEPS[i][0]), 0, 1);
  }
  return sign(`${indian(r, 5)}\u00a0${COMPACT_STEPS[i][1]}`);
}

const MISSING = "—";
const missing = (n: number | null | undefined): n is null | undefined =>
  n === null || n === undefined || Number.isNaN(n);

/** Latin digits to Devanagari, for strings that were assembled elsewhere. */
export function toDevanagariDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => String.fromCharCode(0x0966 + Number(d)));
}

/*
  Symbols that read the same in both scripts. Anything else, "yr" or
  "/1000 live births", is a word, and a word needs a reviewed Nepali form in
  the catalog's units table. Without one the formatter throws rather than
  printing English into a Nepali sentence, which is ADR-0012's rule for every
  string: a build that stops beats a page that switches language mid-figure.
*/
const NEUTRAL_SYMBOLS = new Set(["%", "US$", "रू"]);

function symbolNe(unit: Unit): string {
  const s = unit.symbol ?? "";
  if (unit.symbol_ne) return unit.symbol_ne;
  if (!s || NEUTRAL_SYMBOLS.has(s)) return s;
  throw new Error(
    `Unit ${unit.unit_id} has the symbol "${s}" and no Nepali form. ` +
      `Add symbol_ne for it in the units catalog before using it on the Nepali edition.`,
  );
}

/** Nepali ordinals: words for the first six, then the number and औँ. */
const NE_ORDINAL_WORDS = ["पहिलो", "दोस्रो", "तेस्रो", "चौथो", "पाँचौँ", "छैटौँ"];

export type Numbers = {
  locale: Locale;
  /** A whole number with grouping: 29,164,578 / २,९१,६४,५७८. */
  int(n: number | null | undefined): string;
  /** Fixed decimals: 75.8 / ७५.८. */
  fixed(n: number, dp: number): string;
  /** Short form for axes and tiles: 29.2M / २.९ करोड. */
  compact(n: number): string;
  /** A Gregorian year, never grouped. */
  year(y: number | string): string;
  /** 109th / १०९औँ. */
  ordinal(n: number): string;
  /** A value with its unit. */
  withUnit(value: number, unit: Unit | undefined): string;
};

const en: Numbers = {
  locale: "en",
  int: formatNumber,
  fixed: (n, dp) => n.toFixed(dp),
  compact: formatCompact,
  year: (y) => String(y),
  ordinal: ordinalEn,
  withUnit: formatWithUnit,
};

const ne: Numbers = {
  locale: "ne",
  int: (n) => (missing(n) ? MISSING : neInt(Math.round(n))),
  fixed: (n, dp) => neFixed(n, dp),
  compact: (n) => neCompact(n),
  year: (y) => toDevanagariDigits(String(Number(y))),
  ordinal: (n) => NE_ORDINAL_WORDS[n - 1] ?? `${neInt(n)}औँ`,
  withUnit(value, unit) {
    if (!unit) return ne.int(value);
    const symbol = symbolNe(unit);
    // The same joining rule as English (nothing before % or /, a space
    // before a word), except where the catalog marks the number's place with
    // {n}: Nepali puts some units first, "प्रति १००० जीवित जन्ममा २५.१".
    const join = (n: string) =>
      symbol.includes("{n}")
        ? symbol.replace("{n}", n)
        : !symbol
          ? n
          : /^[%/]/.test(symbol)
            ? `${n}${symbol}`
            : `${n} ${symbol}`;
    switch (unit.unit_kind) {
      case "ratio":
        return join(Math.abs(value) >= 1000 ? ne.int(value) : ne.fixed(value, 1));
      case "currency":
        return `${symbol} ${value >= 1000 ? ne.compact(value) : ne.fixed(value, 2)}`;
      case "duration":
        return join(ne.fixed(value, 1));
      case "area":
        return join(ne.int(value));
      default:
        return ne.int(value);
    }
  },
};

export function numbersFor(locale: Locale): Numbers {
  return locale === "ne" ? ne : en;
}
