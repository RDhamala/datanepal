import type { Metadata } from "next";
import Link from "@/components/kit/Link";
import { CORRECTIONS_URL } from "@/lib/site";
import { PageHead } from "@/components/kit/PageHead";

export const metadata: Metadata = {
  title: "About",
  description:
    "What DataNepal is, how it sources and documents data, and what it deliberately does not publish.",
};

export default function About() {
  return (
    <div className="about-page">
      <PageHead
        crumbs={[{ name: "Nepal", href: "/" }]}
        title="About DataNepal"
        titleNe="डेटानेपालको बारेमा"
        lede="Explore public statistics about Nepal by place and topic."
      />
      <p id="sources">
        <Link href="/datasets/">Browse the data catalogue</Link> or{" "}
        <a id="corrections" href={CORRECTIONS_URL}>
          report an error on GitHub
        </a>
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
      </details>
      <details id="privacy">
        <summary>Privacy</summary>
        <p>Cloudflare Web Analytics counts page views without cookies.</p>
        <p>
          Feedback records your choice and page type. If you opt in, we also count
          search outcomes, profile views and indicator selections in this tab. You can
          turn this off under Feedback. We store only totals, without search text,
          addresses or visitor IDs.
        </p>
      </details>
    </div>
  );
}
