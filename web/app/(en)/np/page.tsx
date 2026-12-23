import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { country } from "@/lib/data";
import { editorialPlace } from "@/lib/editorial";
import { placePreview } from "@/lib/share";
import { PlaceProfile } from "@/components/place/PlaceProfile";

export const metadata: Metadata = {
  title: "Nepal",
  description:
    "Nepal in data: population, education, economy, government, health and more, " +
    "with the provinces, districts and local governments beneath.",
  openGraph: placePreview("/np/", "Nepal"),
};

const FRAME = { maxWidth: 760, maxHeight: 600 };

export default async function NepalPage() {
  const np = await country();
  if (!np) notFound();
  return <PlaceProfile data={await editorialPlace(np, FRAME)} />;
}
