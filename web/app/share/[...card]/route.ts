import { pictures } from "@/lib/share-card";

/* Link preview pictures, written as .jpg files by the static export. */

export const dynamic = "force-static";
export const dynamicParams = false;

type Params = { card: string[] };

export async function generateStaticParams(): Promise<Params[]> {
  return [...(await pictures()).keys()].map((url) => ({
    card: url.split("/").slice(2),
  }));
}

export async function GET(_: Request, { params }: { params: Promise<Params> }) {
  const { card } = await params;
  const picture = (await pictures()).get(`/share/${card.join("/")}`);
  if (!picture) return new Response(null, { status: 404 });
  return new Response(await picture(), { headers: { "content-type": "image/jpeg" } });
}
