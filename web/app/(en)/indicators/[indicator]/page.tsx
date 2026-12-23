import "../../charts.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BUDGET_INDICATOR,
  GDP_INDICATOR,
  HEALTH_INDICATOR,
  DISASTER_INDICATOR,
  FOOD_PRICE_INDICATOR,
  POVERTY_INDICATOR,
  RAINFALL_INDICATOR,
  SPENDING_INDICATOR,
  fiscalSeriesIndicators,
  indicatorBySlug,
  indicatorSlug,
  indicators,
} from "@/lib/data";
import { BudgetIndicatorProfile } from "@/components/indicator/BudgetIndicatorProfile";
import { DisasterIndicatorProfile } from "@/components/indicator/DisasterIndicatorProfile";
import { FiscalSeriesProfile } from "@/components/indicator/FiscalSeriesProfile";
import { FoodPriceIndicatorProfile } from "@/components/indicator/FoodPriceIndicatorProfile";
import { GdpIndicatorProfile } from "@/components/indicator/GdpIndicatorProfile";
import { HealthIndicatorProfile } from "@/components/indicator/HealthIndicatorProfile";
import { PovertyIndicatorProfile } from "@/components/indicator/PovertyIndicatorProfile";
import { RainfallIndicatorProfile } from "@/components/indicator/RainfallIndicatorProfile";
import { SpendingIndicatorProfile } from "@/components/indicator/SpendingIndicatorProfile";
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
  if (ind.indicator_id === SPENDING_INDICATOR)
    return <SpendingIndicatorProfile indicator={ind} />;
  if (ind.indicator_id === HEALTH_INDICATOR)
    return <HealthIndicatorProfile indicator={ind} />;
  if (ind.indicator_id === POVERTY_INDICATOR)
    return <PovertyIndicatorProfile indicator={ind} />;
  if (ind.indicator_id === DISASTER_INDICATOR)
    return <DisasterIndicatorProfile indicator={ind} />;
  if (ind.indicator_id === FOOD_PRICE_INDICATOR)
    return <FoodPriceIndicatorProfile indicator={ind} />;
  if (ind.indicator_id === RAINFALL_INDICATOR)
    return <RainfallIndicatorProfile indicator={ind} />;
  if ((await fiscalSeriesIndicators()).has(ind.indicator_id))
    return <FiscalSeriesProfile indicator={ind} />;
  return ind.indicator_id === BUDGET_INDICATOR ? (
    <BudgetIndicatorProfile indicator={ind} />
  ) : ind.indicator_id === GDP_INDICATOR ? (
    <GdpIndicatorProfile indicator={ind} />
  ) : (
    <IndicatorProfile indicator={ind} />
  );
}
