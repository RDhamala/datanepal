import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { grantsReuse, licenceText, requiredCredit, termsUrl } from "@/lib/licence";
import {
  budgetObservations,
  fiscalObservations,
  gdpObservations,
  disasterObservations,
  povertyObservations,
  healthObservations,
  foodPriceObservations,
  rainfallObservations,
  indicators,
  manifest,
  observations,
} from "@/lib/data";
import { SourceDirectory, type Dataset } from "@/components/SourceDirectory";

export const metadata: Metadata = {
  title: "Sources",
  description: "Sources, publishers and reference years for DataNepal’s statistics.",
};

const names: Record<string, string> = {
  "adb-kidb-nrb": "Current account",
  "adb-kidb-nso": "National accounts",
  "bipad-incidents": "Disaster records",
  "cod-ab-npl": "Administrative boundaries",
  "cod-ps-npl": "Population projections (not shown on pages)",
  "ecn-hor-2026": "House of Representatives election results",
  "fcgo-consolidated-financial-statements": "Local spending and transfers received",
  "mohp-nhfr": "Health facilities",
  "mof-intergovernmental-transfers": "Federal grants to local governments",
  "nrb-cpi": "Consumer price index",
  "nrb-foreign-trade": "Exports and imports",
  "nrb-provincial-gdp": "Provincial GDP",
  "nso-nphc-2021": "National Population and Housing Census",
  "nso-poverty-2023": "Poverty estimates",
  "wfp-food-prices": "Food prices",
  "wfp-rainfall-npl": "Rainfall",
  "wikidata-np-places": "Place names",
  "worldbank-npl": "World Development Indicators",
};

export default async function DatasetsIndex() {
  const catalogue = await indicators();
  const linked = new Map<string, Set<string>>();
  for (const rows of await Promise.all([
    observations(),
    budgetObservations(),
    gdpObservations(),
    povertyObservations(),
    healthObservations(),
    disasterObservations(),
    foodPriceObservations(),
    rainfallObservations(),
    fiscalObservations(),
  ])) {
    for (const row of rows) {
      const ids = linked.get(row.dataset_id) ?? new Set<string>();
      ids.add(row.indicator_id);
      linked.set(row.dataset_id, ids);
    }
  }
  const related = (ids?: Set<string>) =>
    catalogue
      .filter((i) => ids?.has(i.indicator_id))
      .map((i) => ({ id: i.indicator_id, name: i.name_en }));
  const sources: Dataset[] = manifest().sources.map((s) => ({
    id: s.dataset_id,
    name: names[s.dataset_id] ?? s.title,
    title: s.title,
    publisher: s.publisher,
    homepage: s.publisher_homepage,
    provider: s.acquired_indirectly ? s.acquired_from : null,
    url: s.url,
    vintage: s.vintage,
    coverage: s.time_coverage,
    geography: s.geographic_granularity,
    frequency: s.update_frequency,
    retrieved: s.retrieved,
    licence: licenceText(s.licence),
    terms: termsUrl(s),
    credit: requiredCredit(s),
    method: s.methodology_url,
    notes: s.caveats,
    indicators: related(linked.get(s.dataset_id)),
  }));

  // The historical crosswalk is versioned outside the current-release manifest.
  const archive = JSON.parse(readFileSync("../quality/census_social.json", "utf8"));
  sources.push({
    id: archive.dataset_id,
    name: "Census 2011 · Local tables",
    title: archive.title,
    publisher: archive.publisher,
    homepage: null,
    provider: archive.archive,
    url: archive.url,
    vintage: archive.vintage,
    coverage: archive.vintage,
    geography: null,
    frequency: "Decennial census",
    retrieved: null,
    licence: licenceText(archive.licence_id),
    terms: archive.url,
    credit: null,
    method: null,
    notes: [archive.geography],
    indicators: related(
      new Set([
        "households",
        "literacy_rate",
        "population_5plus",
        "literate_population",
        "absent_population_abroad",
      ]),
    ),
  });
  sources.sort((a, b) => a.name.localeCompare(b.name, "en"));
  return (
    <div className="catalogue">
      <div className="dn-page-title">
        <div>Directory</div>
        <h1>Sources</h1>
        <p>Check who published a figure, what it covers and how recent it is.</p>
      </div>
      <SourceDirectory sources={sources} />
      <details className="reuse" id="reuse">
        <summary>Reuse and licences</summary>
        <p>For sources without listed terms, check with the publisher before reuse.</p>
        {manifest()
          .sources.filter((s) => grantsReuse(s.licence))
          .map((s) => (
            <p key={s.dataset_id}>
              {names[s.dataset_id] ?? s.title} ·{" "}
              <a href={termsUrl(s)}>{licenceText(s.licence)}</a>
              {requiredCredit(s) && <> · Source: {requiredCredit(s)}</>}
            </p>
          ))}
      </details>
    </div>
  );
}
