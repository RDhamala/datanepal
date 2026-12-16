import {
  STRIP_LEVELS,
  STRIP_MEASURES,
  stripRows,
  type StripLevel,
  type StripMeasure,
} from "@/lib/strips";

/*
  /strips/<measure>-<level>.json: the peer values behind every dot strip at
  district and local-government level, written once at build time and cached
  by the browser across all the pages that draw them. See lib/strips.
*/

export const dynamic = "force-static";

type Params = { file: string };

export function generateStaticParams(): Params[] {
  return STRIP_MEASURES.flatMap((m) =>
    STRIP_LEVELS.flatMap((l) => [
      { file: `${m}-${l}.json` },
      { file: `${m}-${l}.ne.json` },
    ]),
  );
}

export async function GET(_req: Request, { params }: { params: Promise<Params> }) {
  const { file } = await params;
  const match = file.match(/^(.+)-(district|local)(\.ne)?\.json$/);
  const measure = match?.[1] as StripMeasure | undefined;
  const level = match?.[2] as StripLevel | undefined;
  if (!measure || !level || !STRIP_MEASURES.includes(measure)) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json(await stripRows(measure, level, match?.[3] ? "ne" : "en"));
}
