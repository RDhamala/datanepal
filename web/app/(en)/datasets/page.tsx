import type { Metadata } from "next";
import { grantsReuse, licenceText, requiredCredit, termsUrl } from "@/lib/licence";
import { manifest } from "@/lib/data";
import { SourceDetail } from "@/components/viz/SourceLine";
import { PageHead } from "@/components/kit/PageHead";

export const metadata: Metadata = {
  title: "Data catalogue",
  description: "Sources, publishers and reference years for DataNepal’s statistics.",
};

const names: Record<string, string> = {
  "adb-kidb-nrb": "Merchandise trade and current account",
  "adb-kidb-nso": "National accounts",
  "cod-ab-npl": "Administrative boundaries",
  "cod-ps-npl": "Population projections (not shown on pages)",
  "ecn-hor-2026": "House of Representatives election results",
  "fcgo-consolidated-financial-statements": "Local spending and transfers received",
  "mof-intergovernmental-transfers": "Federal grants to local governments",
  "nrb-cpi": "Consumer price index",
  "nrb-provincial-gdp": "Provincial GDP",
  "nso-nphc-2021": "National Population and Housing Census",
  "wikidata-np-places": "Place names",
  "worldbank-npl": "World Development Indicators",
};

export default function DatasetsIndex() {
  const sources = manifest()
    .sources.map((s) => ({
      ...s,
      label: names[s.dataset_id] ?? s.title,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
  return (
    <div className="catalogue">
      <PageHead
        crumbs={[{ name: "Nepal", href: "/" }]}
        title="Data catalogue"
        titleNe="डेटासेट सूची"
      />
      <ul id="sources" aria-label="Data sources">
        {sources.map((s) => (
          <li key={s.dataset_id} id={s.dataset_id}>
            <SourceDetail s={s} label={s.label} />
          </li>
        ))}
      </ul>
      <details className="reuse" id="reuse">
        <summary>Reuse and licences</summary>
        <p>For sources without listed terms, check with the publisher before reuse.</p>
        {sources
          .filter((s) => grantsReuse(s.licence))
          .map((s) => (
            <p key={s.dataset_id}>
              {s.label} · <a href={termsUrl(s)}>{licenceText(s.licence)}</a>
              {requiredCredit(s) && <> · Source: {requiredCredit(s)}</>}
            </p>
          ))}
      </details>
    </div>
  );
}
