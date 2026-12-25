import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allLocalUnitPaths, localUnitBySlug, placeBySlug } from "@/lib/data";
import { editorialPlace, TYPE_NAME } from "@/lib/editorial";
import { PlacePage } from "@/components/place/PlacePage";
import { placeMetadata } from "@/lib/seo";
import { BreadcrumbLd } from "@/components/kit/StructuredData";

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
  const place = await localUnitBySlug(dist.place_id, local);
  if (!place) return null;
  return { prov, dist, place };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const found = await resolve(params);
  if (!found) return {};
  const { prov, dist, place } = found;
  return placeMetadata(
    place,
    [dist, prov],
    `/np/${prov.slug}/${dist.slug}/${place.slug}/`,
  );
}

const FRAME = { maxWidth: 760, maxHeight: 600 };

export default async function LocalUnitPage({ params }: { params: Promise<Params> }) {
  const found = await resolve(params);
  if (!found) notFound();
  const { prov, dist, place } = found;
  return (
    <>
      <BreadcrumbLd
        trail={[
          { name: "Nepal", href: "/np/" },
          { name: `${prov.name_en} Province`, href: `/np/${prov.slug}/` },
          { name: `${dist.name_en} District`, href: `/np/${prov.slug}/${dist.slug}/` },
        ]}
        current={`${place.name_en} ${TYPE_NAME[place.place_type] ?? "Local government"}`}
      />
      <PlacePage data={await editorialPlace(place, FRAME)} />
    </>
  );
}
