import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { districtsOf, placeBySlug, provinces } from "@/lib/data";
import { editorialPlace } from "@/lib/editorial";
import { PlaceProfile } from "@/components/place/PlaceProfile";
import { FRAME, placeMetaNe } from "../../meta";

type Params = { province: string; district: string };

export async function generateStaticParams(): Promise<Params[]> {
  const out: Params[] = [];
  for (const p of await provinces()) {
    for (const d of await districtsOf(p.place_id)) {
      out.push({ province: p.slug, district: d.slug });
    }
  }
  return out;
}

async function resolve(params: Promise<Params>) {
  const { province, district } = await params;
  const prov = await placeBySlug("province", province);
  return prov ? placeBySlug("district", district, prov.place_id) : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const place = await resolve(params);
  return place ? placeMetaNe(place) : {};
}

export default async function DistrictPageNe({ params }: { params: Promise<Params> }) {
  const place = await resolve(params);
  if (!place) notFound();
  return <PlaceProfile locale="ne" data={await editorialPlace(place, FRAME, "ne")} />;
}
