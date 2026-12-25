import "../../charts.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  datasetsOf,
  fiscalSeriesIndicators,
  indicatorBySlug,
  indicatorSlug,
  indicators,
  licences,
  producerOf,
  type Indicator,
  type SourceDataset,
} from "@/lib/data";
import { metaDescription, siteUrl } from "@/lib/site";
import { JsonLd } from "@/components/kit/StructuredData";
import { citeIndicator } from "@/lib/cite";
import { CiteThis } from "@/components/kit/CiteThis";
import datasetSections from "@/generated/sections";
import { FiscalSeriesProfile } from "@/components/indicator/FiscalSeriesProfile";
import { nepalTitle } from "@/lib/seo";
import { IndicatorProfile } from "@/components/indicator/IndicatorProfile";

/*
  Indicator page. The template lives in components/indicator/IndicatorProfile,
  which picks one of its layouts from the shape of the data: a national
  annual series, a census measure published below the national level, or a
  result by party. Federal grants to local governments and provincial GDP
  have templates of their own, BudgetIndicatorProfile and
  GdpIndicatorProfile, because their periods are fiscal years; so does every
  national fiscal-year series, through FiscalSeriesProfile.
*/

type Params = { indicator: string };

export async function generateStaticParams(): Promise<Params[]> {
  return (await indicators()).map((i) => ({
    indicator: indicatorSlug(i.indicator_id),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { indicator } = await params;
  const i = await indicatorBySlug(indicator);
  if (!i) return {};
  return {
    title: nepalTitle(i.name_en),
    description: metaDescription(i.definition ?? `${i.name_en} for Nepal.`),
  };
}

/*
  The indicator as a schema.org Dataset, for Google Dataset Search. It names
  the publishers as creators and links their pages, and states a licence only
  where every source grants a real one (an SPDX licence) and they agree. There
  is no temporal coverage: the catalogue records years per dataset, not per
  indicator, and a guessed range is worse than none. No distribution either,
  because the site offers no downloads.
*/
async function datasetLd(ind: Indicator, sources: SourceDataset[], path: string) {
  const byId = new Map((await licences()).map((l) => [l.licence_id, l]));
  const granted = [...new Set(sources.map((s) => s.licence))].map((id) => byId.get(id));
  const licence =
    granted.length === 1 && granted[0]?.spdx_id && granted[0].url
      ? granted[0].url
      : null;
  const publishers = [...new Map(sources.map((s) => [s.publisher, s])).values()];
  const base = ind.definition ?? `${ind.name_en} for Nepal.`;
  // Google asks for at least 50 characters; a short definition gets its source.
  const description =
    base.length >= 50
      ? base
      : `${base} Published by ${publishers.map((s) => s.publisher).join(", ")}.`;
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: ind.name_en,
    description,
    url: siteUrl(path),
    isAccessibleForFree: true,
    spatialCoverage: { "@type": "Place", name: "Nepal" },
    creator: publishers.map((s) => ({
      "@type": "Organization",
      name: s.publisher,
      ...(s.publisher_homepage ? { url: s.publisher_homepage } : {}),
    })),
    isBasedOn: [...new Set(sources.map((s) => s.url))],
    ...(licence ? { license: licence } : {}),
    includedInDataCatalog: {
      "@type": "DataCatalog",
      name: "DataNepal",
      url: siteUrl("/"),
    },
  };
}

async function profileOf(ind: Indicator) {
  // A dataset whose figures need a page of their own brings it.
  const Own = datasetSections.find((d) => d.indicatorPages?.[ind.indicator_id])
    ?.indicatorPages?.[ind.indicator_id];
  if (Own) return <Own indicator={ind} />;
  if ((await fiscalSeriesIndicators()).has(ind.indicator_id))
    return <FiscalSeriesProfile indicator={ind} />;
  return <IndicatorProfile indicator={ind} />;
}

export default async function IndicatorPage({ params }: { params: Promise<Params> }) {
  const { indicator } = await params;
  const ind = await indicatorBySlug(indicator);
  if (!ind) notFound();
  const sources = (await datasetsOf([ind.indicator_id]))
    .map(producerOf)
    .filter((s) => s !== null);
  return (
    <>
      <JsonLd data={await datasetLd(ind, sources, `/indicators/${indicator}/`)} />
      {await profileOf(ind)}
      <CiteThis
        citation={citeIndicator(ind.name_en, sources, `/indicators/${indicator}/`)}
      />
    </>
  );
}
