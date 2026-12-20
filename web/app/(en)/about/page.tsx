import type { Metadata } from "next";
import Link from "next/link";
import { CORRECTIONS_URL } from "@/lib/site";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";

export const metadata: Metadata = {
  title: "About",
  description:
    "What DataNepal is, how it sources and documents data, and what it deliberately does not publish.",
};

export default function About() {
  return (
    <div className="max-w-prose space-y-10">
      <PageHead
        crumbs={[{ name: "Nepal", href: "/" }]}
        title="About DataNepal"
        titleNe="डेटानेपालको बारेमा"
        lede="Explore public statistics about Nepal by place and topic."
      />
      <Section id="sources" title="Our sources">
        <p>
          We check totals and place names before publishing. We show aggregate figures
          and label estimates and projections. See the{" "}
          <Link href="/datasets/">data catalogue</Link> for publishers and licences.
        </p>
      </Section>

      <Section id="maps" title="Map boundaries">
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
      </Section>
      <Section id="corrections" title="Corrections">
        <p>
          <a href={CORRECTIONS_URL}>Report an error on GitHub</a> with the page link and
          the figure or name to check.
        </p>
      </Section>
    </div>
  );
}
