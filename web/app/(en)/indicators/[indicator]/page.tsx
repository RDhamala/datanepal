import "../../charts.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  fiscalSeriesIndicators,
  indicatorBySlug,
  indicatorSlug,
  indicators,
} from "@/lib/data";
import datasetSections from "@/generated/sections";
import { FiscalSeriesProfile } from "@/components/indicator/FiscalSeriesProfile";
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
    title: i.name_en,
    description: i.definition ?? `${i.name_en} for Nepal.`,
  };
}

export default async function IndicatorPage({ params }: { params: Promise<Params> }) {
  const { indicator } = await params;
  const ind = await indicatorBySlug(indicator);
  if (!ind) notFound();
  // A dataset whose figures need a page of their own brings it.
  const Own = datasetSections.find((d) => d.indicatorPages?.[ind.indicator_id])
    ?.indicatorPages?.[ind.indicator_id];
  if (Own) return <Own indicator={ind} />;
  if ((await fiscalSeriesIndicators()).has(ind.indicator_id))
    return <FiscalSeriesProfile indicator={ind} />;
  return <IndicatorProfile indicator={ind} />;
}
