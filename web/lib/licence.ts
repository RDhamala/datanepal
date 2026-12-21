/**
 * Licence wording, kept apart from DataNepal's own reuse decision.
 *
 * Three identifiers in the catalogue are not licences at all: `gov-open`,
 * `nso-official-statistics` and `unknown`. Each records that the publisher
 * states no open-licence grant, and the first two record a project decision
 * to republish aggregates with attribution anyway. Printing them as
 * "Government open data" or "NSO official statistics" in a licence column
 * read as a grant the publisher never made. So a reader sees "No open licence
 * stated" there, with the publisher's own terms linked, and DataNepal's
 * assessment is worded as an assessment wherever it appears.
 *
 * Pure, so client components can use it. The set of real licences is the
 * licences with an SPDX id; `lib/data.test.ts` checks this list against
 * licences.parquet so the two cannot drift.
 */

/** Licence ids that are real open-licence grants (an SPDX id exists). */
export const OPEN_LICENCES: ReadonlySet<string> = new Set([
  "cc0-1.0",
  "cc-by-4.0",
  "cc-by-igo-3.0",
  "cc-by-sa-4.0",
  "odbl-1.0",
]);

export const NO_OPEN_LICENCE = "No open licence stated";

export function isOpenLicence(id: string): boolean {
  return OPEN_LICENCES.has(id);
}

/**
 * A publisher's own written terms that do grant reuse, though they are not a
 * standard licence and have no SPDX id. ADB's Key Indicators Database terms
 * permit commercial reuse with attribution; printing them as "No open licence
 * stated" would understate a grant the publisher did make.
 */
export const STATED_TERMS: ReadonlyMap<string, string> = new Map([
  ["adb-kidb-terms", "ADB KIDB terms of use"],
]);

/**
 * Credit a licence requires in its own words, beyond naming the publisher.
 * ADB's KIDB terms ask for the database to be cited as below, with the date
 * the data was accessed, wherever its figures are used -- including when NSO
 * or NRB produced them -- so the producer credit alone does not satisfy it.
 */
const REQUIRED_CREDIT: ReadonlyMap<string, string> = new Map([
  [
    "adb-kidb-terms",
    "Asian Development Bank: Key Indicators Database Online (https://kidb.adb.org)",
  ],
]);

/** The credit a source's licence requires, with its access date, or null. */
export function requiredCredit(s: {
  licence: string;
  retrieved: string;
}): string | null {
  const credit = REQUIRED_CREDIT.get(s.licence);
  return credit ? `${credit}, accessed ${s.retrieved}` : null;
}

/** True when the id records an actual grant of reuse: a licence or stated terms. */
export function grantsReuse(id: string): boolean {
  return isOpenLicence(id) || STATED_TERMS.has(id);
}

/**
 * A licence id as a short reader-facing name. Creative Commons ids read as
 * their badge ("CC BY 4.0"), unchanged from before; anything that is not a
 * grant reads "No open licence stated".
 */
export function licenceText(id: string): string {
  if (id === "odbl-1.0") return "ODbL 1.0";
  if (isOpenLicence(id)) return id.toUpperCase().replace(/-/g, " ");
  const terms = STATED_TERMS.get(id);
  if (terms) return terms;
  return NO_OPEN_LICENCE;
}

/**
 * DataNepal's reuse assessment for a source with no open licence, worded as
 * the project's decision and not as the publisher's term.
 */
export const REUSE_ASSESSMENT =
  "DataNepal's assessment, not a licence from the publisher: these official figures are republished as aggregates, with attribution. Check the publisher's terms before commercial reuse.";

/** Where a reader checks the terms for one source: the publisher's licence
    or terms page if the catalogue records one, otherwise the source page. */
export function termsUrl(s: {
  licence_statement_url: string | null;
  url: string;
}): string {
  return s.licence_statement_url || s.url;
}

/**
 * The commercial-reuse line for one source. Stated as permitted only under a
 * real grant that permits it; otherwise it says the publisher states nothing,
 * whatever the catalogue's own assessment field holds.
 */
export function commercialText(licenceId: string): string {
  if (grantsReuse(licenceId))
    return `Permitted under ${licenceText(licenceId)}${licenceId === "cc0-1.0" ? "" : ", with attribution"}`;
  return "Not stated by the publisher";
}
