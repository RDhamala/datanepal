import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allLocalUnitPaths, localUnitBySlug, placeBySlug } from "@/lib/data";
import { editorialPlace } from "@/lib/editorial";
import { PlaceProfile } from "@/components/place/PlaceProfile";
import { FRAME, placeMetaNe } from "../../../meta";

type Params = { province: string; district: string; local: string };

export async function generateStaticParams(): Promise<Params[]> {
  return allLocalUnitPaths();
}

async function resolve(params: Promise<Params>) {
  const { province, district, local } = await params;
  const prov = await placeBySlug("province", province);
  if (!prov) return null;
  const dist = await placeBySlug("district", district, prov.place_id);
  if (!dist) return null;
  return (await localUnitBySlug(dist.place_id, local)) ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const place = await resolve(params);
  return place ? placeMetaNe(place) : {};
}

export default async function LocalUnitPageNe({ params }: { params: Promise<Params> }) {
  const place = await resolve(params);
  if (!place) notFound();
  return <PlaceProfile locale="ne" data={await editorialPlace(place, FRAME, "ne")} />;
}
