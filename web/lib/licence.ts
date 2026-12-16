/**
 * A licence id as a short reader-facing name. Creative Commons ids read as
 * their badge ("CC BY 4.0"); the rest are the names in licences.json, cut
 * before their parenthetical.
 */
const LICENCE_NAME: Record<string, string> = {
  "gov-open": "Government open data",
  unknown: "Reuse terms unknown",
  "nso-official-statistics": "NSO official statistics",
  "odbl-1.0": "ODbL 1.0",
};
export function licenceText(id: string) {
  if (LICENCE_NAME[id]) return LICENCE_NAME[id];
  if (/^cc/i.test(id)) return id.toUpperCase().replace(/-/g, " ");
  return id;
}
