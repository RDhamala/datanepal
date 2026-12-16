import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { indicatorBySlug, indicatorSlug, indicators } from "@/lib/data";
import { IndicatorProfile } from "@/components/indicator/IndicatorProfile";

/*
  Indicator page. The template lives in components/indicator/IndicatorProfile,
  which picks one of its layouts from the shape of the data: a national
  annual series, a census measure published below the national level, or a
  result by party.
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
  return <IndicatorProfile indicator={ind} />;
}
