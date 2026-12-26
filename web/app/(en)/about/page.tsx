import type { Metadata } from "next";
import Link from "@/components/kit/Link";
import { Pilot } from "@/components/Pilot";

const CONTACT = "info@datanepal.org";

export const metadata: Metadata = {
  title: "About",
  description:
    "What DataNepal is, how to report an error in its figures for Nepal, and what the site counts.",
};

export default function About() {
  return (
    <div className="about-page">
      <div className="dn-page-title">
        <div>About</div>
        <h1>Public statistics for Nepal</h1>
        <p>Official statistics, place by place.</p>
      </div>
      <p>
        DataNepal is independent and not run by the government. It is free to use and
        built from publicly available data.
      </p>
      <nav className="dn-about-links" aria-label="Explore DataNepal">
        <Link href="/places/">Places</Link>
        <Link href="/indicators/">Indicators</Link>
        <Link href="/compare/">Compare</Link>
        <a href="#privacy">Privacy</a>
        <Pilot />
      </nav>
      <p id="sources">
        <Link href="/datasets/">See the sources</Link>, or report an error to{" "}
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
        <p>
          We check totals and place names at every update, and label estimates and
          projections.
        </p>
      </details>
      {/* Every statement here is checked against lib/pilot.ts, functions/api/pilot.ts
          and the analytics script. Shorten it, but keep it true. */}
      <details id="privacy">
        <summary>Privacy</summary>
        <p>
          Cloudflare hosts the site, so it handles your IP address. It counts page views
          without cookies.
        </p>
        <p>
          Feedback sends your answer and page type. If you agree there, we also count
          searches and what you open in that tab. We keep totals only, never search text
          or IP addresses.
        </p>
      </details>
    </div>
  );
}
