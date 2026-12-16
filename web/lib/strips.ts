/**
 * Peer values for dot strips, as shared static files.
 *
 * Every local-government page used to carry all 753 peers of each of its
 * three strips inline, twice: once as circles, once in the RSC payload. The
 * values are the same on every page at a level, so they are written once to
 * /strips/<measure>-<level>.json and fetched by the strip after hydration.
 * The page keeps what differs per place: its own value, its rank, the range.
 */

import { places } from "./data";
import type { Locale } from "./i18n/locale";
import { nameIn } from "./i18n/paths";
import { householdSizeOf, LOCAL_TYPES, peersOf } from "./place";
import type { StripSource } from "@/components/kit/DotStrip";

export const STRIP_MEASURES = [
  "population",
  "people-per-household",
  "literacy_rate",
] as const;
export const STRIP_LEVELS = ["district", "local"] as const;
export type StripMeasure = (typeof STRIP_MEASURES)[number];
export type StripLevel = (typeof STRIP_LEVELS)[number];

/** Below this many peers the strip stays inline; seven provinces cost nothing. */
export const INLINE_MAX = 20;

export const levelOf = (placeType: string): StripLevel | null =>
  LOCAL_TYPES.includes(placeType)
    ? "local"
    : placeType === "district"
      ? "district"
      : null;

/** One file per edition: the values are shared, the names are not. */
export const stripSrc = (
  measure: StripMeasure,
  level: StripLevel,
  locale: Locale = "en",
) => `/strips/${measure}-${level}${locale === "ne" ? ".ne" : ""}.json`;

async function valuesOf(measure: StripMeasure, level: StripLevel) {
  const placeType = level === "local" ? LOCAL_TYPES[0] : level;
  return measure === "people-per-household"
    ? householdSizeOf(placeType)
    : peersOf(measure, placeType);
}

/** The file's rows: [place_id, English name, value], highest first. */
export async function stripRows(
  measure: StripMeasure,
  level: StripLevel,
  locale: Locale = "en",
) {
  const [values, all] = await Promise.all([valuesOf(measure, level), places()]);
  const name = new Map(all.map((p) => [p.place_id, nameIn(p, locale)]));
  return [...values]
    .map(([id, v]) => [id, name.get(id) ?? id, Math.round(v * 1e4) / 1e4] as const)
    .sort((a, b) => b[2] - a[2]);
}

/**
 * What a strip needs on the page when its peers are in a file: the source,
 * the count, the range, and this place's own value and rank.
 */
export function stripSource(
  values: Map<string, number>,
  measure: StripMeasure,
  level: StripLevel,
  focus: { id: string; name: string },
  locale: Locale = "en",
): StripSource {
  const vs = [...values.values()];
  const own = values.get(focus.id);
  const rounded = (v: number) => Math.round(v * 1e4) / 1e4;
  return {
    src: stripSrc(measure, level, locale),
    count: values.size,
    min: rounded(Math.min(...vs)),
    max: rounded(Math.max(...vs)),
    focus:
      own === undefined
        ? undefined
        : { id: focus.id, name: focus.name, value: rounded(own) },
    focusRank:
      own === undefined
        ? undefined
        : vs.filter((v) => rounded(v) > rounded(own)).length + 1,
  };
}
