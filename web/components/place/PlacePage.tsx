import { readerData } from "@/lib/reader";
import type { EditorialPlace } from "@/lib/editorial";
import type { Place } from "@/lib/place-stories";
import places from "@/generated/home.json";
import { PlaceEntry } from "@/components/PlaceEntry";
import type { Nearby } from "@/components/HomeExplorer";
import { PlaceProfile } from "./PlaceProfile";

/** The map reader and the full profile of one place, with only its own data. */
export async function PlacePage({ data }: { data: EditorialPlace }) {
  const { place_id: id, parent_place_id: parent, admin_level } = data.place;
  const level = Number(admin_level);
  const district = level === 3 ? parent : level === 2 ? id : undefined;
  const nearby: Nearby | undefined =
    district &&
    (await import(`@/generated/breakdowns/${district}.json`)).default.nearby;
  const place: Place | undefined = [...places, ...(nearby?.places ?? [])].find(
    (p) => p.id === id,
  );
  if (!place) throw new Error("No map figures for " + id);
  return (
    <PlaceEntry key={id} place={place} nearby={nearby} {...await readerData()}>
      <PlaceProfile data={data} />
    </PlaceEntry>
  );
}
