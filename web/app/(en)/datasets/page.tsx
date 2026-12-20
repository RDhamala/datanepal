import type { Metadata } from "next";
import { manifest } from "@/lib/data";
import { licenceText, termsUrl } from "@/lib/licence";
import { PageHead } from "@/components/kit/PageHead";

export const metadata: Metadata = {
  title: "Data catalogue",
  description: "Sources, publishers and reference years for DataNepal’s statistics.",
};

const names: Record<string, string> = {
  "cod-ab-npl": "Administrative boundaries",
  "cod-ps-npl": "Population projections",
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
            <div>
              <a href={s.url}>
                {s.label}
                <span aria-hidden> ↗</span>
              </a>
              <p>{s.publisher}</p>
            </div>
            <div>
              <span>{s.vintage}</span>
              <a href={termsUrl(s)}>{licenceText(s.licence)}</a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
