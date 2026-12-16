import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { placeBySlug, provinces } from "@/lib/data";
import { editorialPlace } from "@/lib/editorial";
import { PlaceProfile } from "@/components/place/PlaceProfile";
import { FRAME, placeMetaNe } from "../meta";

type Params = { province: string };

export async function generateStaticParams(): Promise<Params[]> {
  return (await provinces()).map((p) => ({ province: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const place = await placeBySlug("province", (await params).province);
  return place ? placeMetaNe(place) : {};
}

export default async function ProvincePageNe({ params }: { params: Promise<Params> }) {
  const place = await placeBySlug("province", (await params).province);
  if (!place) notFound();
  return <PlaceProfile locale="ne" data={await editorialPlace(place, FRAME, "ne")} />;
}
