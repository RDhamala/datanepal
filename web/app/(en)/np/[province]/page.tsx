import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { placeBySlug, provinces } from "@/lib/data";
import { editorialPlace } from "@/lib/editorial";
import { PlacePage } from "@/components/place/PlacePage";
import { placeMetadata } from "@/lib/seo";
import { BreadcrumbLd } from "@/components/kit/StructuredData";

type Params = { province: string };

export async function generateStaticParams(): Promise<Params[]> {
  return (await provinces()).map((p) => ({ province: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { province } = await params;
  const place = await placeBySlug("province", province);
  return place ? placeMetadata(place, [], `/np/${province}/`) : {};
}

const FRAME = { maxWidth: 760, maxHeight: 600 };

export default async function ProvincePage({ params }: { params: Promise<Params> }) {
  const { province } = await params;
  const place = await placeBySlug("province", province);
  if (!place) notFound();
  return (
    <>
      <BreadcrumbLd
        trail={[{ name: "Nepal", href: "/np/" }]}
        current={`${place.name_en} Province`}
      />
      <PlacePage data={await editorialPlace(place, FRAME)} />
    </>
  );
}
