/** Types for search-normalize.mjs, which stays plain JS so `node` can run it. */

export function fold(s: string | null | undefined): string;
export function normalise(s: string | null | undefined): string;
export function compact(s: string | null | undefined): string;
export const TYPE_LABEL: Record<string, string>;
export const TYPE_CODE: Record<string, string>;
export const TYPE_FROM_CODE: Record<string, string>;
export const TYPE_ORDER: Record<string, number>;
export function splitType(q: string): { rest: string; type: string | null };
export function nepaliBase(nameNe: string | null | undefined, type: string): string;
export function publishedAliases(
  places: Map<string, { name_en: string; name_ne: string | null; place_type: string }>,
  names: { place_id: string; lang: string; name: string | null }[],
): Map<string, string[]>;
