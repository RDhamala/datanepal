import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { country } from "@/lib/data";
import { editorialPlace } from "@/lib/editorial";
import { t } from "@/lib/i18n";
import { PlaceProfile } from "@/components/place/PlaceProfile";

export const metadata: Metadata = {
  title: t("ne", "place.nepal"),
};

const FRAME = { maxWidth: 760, maxHeight: 600 };

export default async function NepalPageNe() {
  const np = await country();
  if (!np) notFound();
  return <PlaceProfile locale="ne" data={await editorialPlace(np, FRAME, "ne")} />;
}
