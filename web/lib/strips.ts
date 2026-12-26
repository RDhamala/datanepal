import { LOCAL_TYPES } from "./place";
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

/**
 * What a strip needs on the page when its peers are in a file: the source,
 * the count, the range, and this place's own value and rank.
 */
export function stripSource(
  values: Map<string, number>,
  measure: StripMeasure,
  level: StripLevel,
  focus: { id: string; name: string },
): StripSource {
  const vs = [...values.values()];
  const own = values.get(focus.id);
  const rounded = (v: number) => Math.round(v * 1e4) / 1e4;
  return {
    measure,
    level,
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
