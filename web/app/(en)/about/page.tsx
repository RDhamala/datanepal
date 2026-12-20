import { SectionTabs } from "@/components/kit/PlaceNav";
import type { Metadata } from "next";
import Link from "next/link";
import { manifest } from "@/lib/data";
import { CORRECTIONS_URL } from "@/lib/site";
import { formatNumber } from "@/lib/format";
import { licenceText } from "@/lib/licence";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";

export const metadata: Metadata = {
  title: "About",
  description:
    "What DataNepal is, how it sources and documents data, and what it deliberately does not publish.",
};

/*
  About, Phase 4 of the December 2026 UI plan: plain text in the site's type,
  with the method, the licences and the pipeline as short ruled lists rather
  than paragraphs.
*/

const PIPELINE: [string, string][] = [
  ["Sources", "Official releases, fetched by connectors that identify themselves."],
  ["Ingestion", "Each source loaded as published, with its shape checked on arrival."],
  ["Warehouse", "One DuckDB file, rebuilt from the raw loads."],
  ["Transform", "dbt conforms every source to the OCHA P-code spine and tests it."],
  ["Publish", "Tables exported with their catalog entry, or not at all."],
  ["Site", "This static site, built from the published tables."],
];

const RULES: [string, string][] = [
  [
    "Aggregates only",
    "No personal data is ingested, stored or published. Where a source offers only rows about people, they are summed at ingestion and discarded.",
  ],
  [
    "Who made it",
    "Every figure credits the organisation that produced it, not the platform a copy came from.",
  ],
  [
    "When it refers to",
    "A reference period is not the date we fetched it, and a projection is never shown as a census count.",
  ],
  [
    "Names as published",
    "Place names are never transliterated. Where no Nepali name is published, the page says so.",
  ],
  [
    "Revisions kept",
    "A superseded value keeps the date it was replaced, and the history can be downloaded.",
  ],
];

export default function About() {
  const m = manifest();
  const licences = [
    ...new Set(m.tables.flatMap((t) => t.contributing_licences).map(licenceText)),
  ];

  return (
    <div className="space-y-16">
      <PageHead
        crumbs={[{ name: "Nepal", href: "/" }]}
        title="About DataNepal"
        titleNe="डेटानेपालको बारेमा"
        lede="DataNepal brings public statistics about Nepal together by place and topic. Explore the figures, check their sources and download the data."
      />
      <SectionTabs
        sections={[
          { id: "rules", label: "Principles" },
          { id: "pipeline", label: "Data process" },
          { id: "maps", label: "Map boundaries" },
          { id: "corrections", label: "Corrections" },
          { id: "licences", label: "Licences" },
        ]}
      />

      <div className="grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,40rem)_16rem] lg:justify-start">
        <div className="space-y-16">
          <Section id="rules" title="What we hold to">
            <List items={RULES} />
          </Section>

          <Section
            id="pipeline"
            title="How data gets here"
            sub="Refreshed monthly. A refresh publishes only if every test passes."
          >
            <List items={PIPELINE} numbered />
          </Section>

          <Section id="maps" title="Map boundaries">
            <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
              Maps follow Nepal’s revised outline around Limpiyadhura, Lipulekh and
              Kalapani. This area is disputed by Nepal and India. We adapted the
              northern edge of Byas from{" "}
              <a href="https://github.com/openknowledgenp/localboundaries/blob/54f496a289670ab4fd781d8191c12a0f4cad7c15/public/data/local-level/sudurpashchim.geojson">
                Open Knowledge Nepal’s LocalBoundaries
              </a>{" "}
              (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>),
              rounded the coordinates and joined them to the{" "}
              <a href="https://data.humdata.org/dataset/cod-ab-npl">
                UN OCHA administrative boundaries
              </a>{" "}
              (CC BY-IGO 3.0) for Byas, Darchula and Sudur Paschim. Downloadable
              boundary files, area figures and census counts retain their original
              coverage.
            </p>
          </Section>

          <Section id="corrections" title="Corrections">
            <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
              If a figure, name or label here looks wrong,{" "}
              <a href={CORRECTIONS_URL} rel="noopener noreferrer" target="_blank">
                report it as an issue on GitHub
              </a>
              , with the page and, if you can, a link to the publisher&rsquo;s own
              figure. Reports and their fixes are public.
            </p>
            <p className="text-ink-soft mt-3 max-w-prose text-[14px] leading-relaxed">
              Where a figure differs from what its publisher released, the error is ours
              and is fixed in the pipeline, not by editing the page. Where the
              publisher&rsquo;s own figure looks wrong, it stays as published and the
              question is added to the dataset&rsquo;s caveats in the{" "}
              <Link href="/datasets/">data catalogue</Link>. Every change to a published
              value is kept in the revision history.
            </p>
          </Section>

          <Section id="licences" title="Licences">
            <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
              Each source keeps its own licence; nothing upstream is relicensed. A
              published table&rsquo;s licence is the most restrictive of its inputs, and
              it is stated beside every table in the{" "}
              <Link href="/datasets/">data catalogue</Link>. The code that builds the
              site is MIT-licensed.
            </p>
            <p className="text-ink-faint mt-3 text-[13px]">
              In use: {licences.join(", ")}.
            </p>
          </Section>
        </div>

        <aside className="about-facts">
          <dl className="m-0 space-y-5 text-[13px]">
            <div>
              <dt className="text-ink-faint">Source datasets</dt>
              <dd className="text-ink tabular m-0 mt-0.5 text-[1.5rem] font-semibold">
                {m.sources.length}
              </dd>
            </div>
            <div>
              <dt className="text-ink-faint">Published tables</dt>
              <dd className="text-ink tabular m-0 mt-0.5 text-[1.5rem] font-semibold">
                {m.table_count}
              </dd>
            </div>
            {m.history && (
              <div>
                <dt className="text-ink-faint">Revisions on record</dt>
                <dd className="text-ink tabular m-0 mt-0.5 text-[1.5rem] font-semibold">
                  {formatNumber(m.history.row_count)}
                </dd>
              </div>
            )}
          </dl>
          <ul className="border-line m-0 mt-6 list-none space-y-2 border-t p-0 pt-4 text-[13px]">
            <li>
              <Link href="/datasets/">Data catalogue</Link>
            </li>
            <li>
              <a
                href="https://github.com/RDhamala/datanepal"
                rel="noopener noreferrer"
                target="_blank"
              >
                Source code
              </a>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}

function List({ items, numbered }: { items: [string, string][]; numbered?: boolean }) {
  const Tag = numbered ? "ol" : "ul";
  return (
    <Tag className="m-0 list-none p-0">
      {items.map(([term, text], i) => (
        <li
          key={term}
          className="border-line grid gap-x-6 gap-y-1 border-b py-3 text-[14px] sm:grid-cols-[11rem_minmax(0,1fr)]"
        >
          <span className="text-ink font-medium">
            {numbered && <span className="text-ink-faint tabular mr-2">{i + 1}</span>}
            {term}
          </span>
          <span className="text-ink-soft leading-relaxed">{text}</span>
        </li>
      ))}
    </Tag>
  );
}
