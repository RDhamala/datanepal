import { OutLink } from "@/components/kit/OutLink";
import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { grantsReuse, licenceText, requiredCredit, termsUrl } from "@/lib/licence";
import { heldObservations, indicators, manifest, observations } from "@/lib/data";
import { siteDatasets } from "@/lib/registry";
import { SourceDirectory, type Dataset } from "@/components/SourceDirectory";

export const metadata: Metadata = {
  title: "Sources of Nepal statistics",
  description: "Sources, publishers and reference years for DataNepal’s statistics.",
};

export default async function DatasetsIndex() {
  const catalogue = await indicators();
  const linked = new Map<string, Set<string>>();
  for (const rows of await Promise.all([observations(), heldObservations()])) {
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
    name: siteDatasets[s.dataset_id]?.title ?? s.title,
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
              {siteDatasets[s.dataset_id]?.title ?? s.title} ·{" "}
              <OutLink href={termsUrl(s)}>{licenceText(s.licence)}</OutLink>
              {requiredCredit(s) && <> · Source: {requiredCredit(s)}</>}
            </p>
          ))}
      </details>
      {/* The only credit for the maps, and as short as their licences allow: who made
          the boundaries, the licence, a link to each, and that we changed them. */}
      <p id="maps" className="map-credit">
        Maps adapted from{" "}
        <OutLink href="https://data.humdata.org/dataset/cod-ab-npl">UN OCHA</OutLink> (
        <OutLink href="https://creativecommons.org/licenses/by/3.0/igo/">
          CC BY-IGO 3.0
        </OutLink>
        ) and{" "}
        <OutLink href="https://github.com/openknowledgenp/localboundaries">
          Open Knowledge Nepal
        </OutLink>{" "}
        (
        <OutLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</OutLink>
        ). Terrain:{" "}
        <OutLink href="https://registry.opendata.aws/terrain-tiles/">
          U.S. Geological Survey
        </OutLink>
        .
      </p>
    </div>
  );
}
