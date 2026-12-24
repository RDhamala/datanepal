import type { Metadata } from "next";
import Link from "@/components/kit/Link";
import { Pilot } from "@/components/Pilot";

const CONTACT = "info@datanepal.org";

export const metadata: Metadata = {
  title: "About",
  description:
    "What DataNepal is, how it sources and documents data, and what it deliberately does not publish.",
};

export default function About() {
  return (
    <div className="about-page">
      <div className="dn-page-title">
        <div>About</div>
        <h1>Public statistics for Nepal</h1>
        <p>
          DataNepal connects official statistics to the places they describe. Explore
          figures at country, province, district and local government level.
        </p>
      </div>
      <nav className="dn-about-links" aria-label="Explore DataNepal">
        <Link href="/places/">Places</Link>
        <Link href="/indicators/">Indicators</Link>
        <Link href="/compare/">Compare</Link>
        <a href="#maps">Map credits</a>
        <a href="#privacy">Privacy</a>
        <Pilot />
      </nav>
      <p id="sources">
        <Link href="/datasets/">Browse the data catalogue</Link>, or report an error to{" "}
        {/* Cloudflare rewrites addresses in HTML unless told not to, and React
            would then find a page it did not write. */}
        <span
          id="corrections"
          dangerouslySetInnerHTML={{
            __html: `<!--email_off--><a href="mailto:${CONTACT}">${CONTACT}</a><!--/email_off-->`,
          }}
        />
        .
      </p>
      <details id="methodology">
        <summary>How we check the data</summary>
        <p>We check totals and place names and label estimates and projections.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Places match on UN OCHA codes: 7 provinces, 77 districts, 753 local
            governments.
          </li>
          <li>
            Population is the 2021 census. UNFPA&rsquo;s 2023 projection is not shown.
          </li>
          <li>Budgets use Nepal&rsquo;s fiscal year (mid-July to mid-July).</li>
          <li>Share released = release ÷ original allocation, never capped.</li>
          <li>Sources are checked monthly; changes are kept in a revision history.</li>
        </ul>
      </details>
      <details id="maps">
        <summary>Map boundaries and credits</summary>
        <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
          Maps follow Nepal’s revised outline around Limpiyadhura, Lipulekh and
          Kalapani. This area is disputed by Nepal and India. We adapted the northern
          edge of Byas from{" "}
          <a href="https://github.com/openknowledgenp/localboundaries/blob/54f496a289670ab4fd781d8191c12a0f4cad7c15/public/data/local-level/sudurpashchim.geojson">
            Open Knowledge Nepal’s LocalBoundaries
          </a>{" "}
          (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>),
          rounded the coordinates and joined them to the{" "}
          <a href="https://data.humdata.org/dataset/cod-ab-npl">
            UN OCHA administrative boundaries
          </a>{" "}
          (CC BY-IGO 3.0) for Byas, Darchula and Sudur Paschim. Census figures and areas
          retain their original coverage.
        </p>
        <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
          The mountains on the homepage map are drawn from{" "}
          <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>. SRTM
          and GMTED2010 terrain data courtesy of the U.S. Geological Survey.
        </p>
      </details>
      <details id="privacy">
        <summary>Privacy</summary>
        <p>
          Cloudflare hosts the site and handles every request, including your IP
          address. Cloudflare Web Analytics counts page views without cookies.
        </p>
        <p>
          Feedback records your choice and page type. If you opt in, we also count the
          kind of search result you choose or that a search found nothing, the chart
          view you switch to and the indicators you open on a place page. The choice
          lasts for this tab only, and Do Not Track or Global Privacy Control turns it
          off. You can turn it off under Feedback. We store only totals, without search
          text, IP addresses or visitor IDs.
        </p>
      </details>
    </div>
  );
}
