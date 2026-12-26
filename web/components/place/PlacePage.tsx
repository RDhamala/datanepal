import { readerData } from "@/lib/reader";
import type { EditorialPlace } from "@/lib/editorial";
import { byName, type Place } from "@/lib/place-stories";
import places from "@/generated/home.json";
import { localLayout, STARTS } from "@/lib/local-labels";
import { PlaceEntry } from "@/components/PlaceEntry";
import type { Nearby } from "@/components/HomeExplorer";
import { PlaceProfile } from "./PlaceProfile";

// A district's page and those of its local governments share one map.
const drawn = new Map<string, Nearby>();
async function nearbyIn(district: string) {
  const done = drawn.get(district);
  if (done) return done;
  const { places, shapes }: Nearby = (
    await import(`@/generated/breakdowns/${district}.json`)
  ).default.nearby;
  const named = [...places]
    .sort(byName)
    .map((p) => ({ name: p.name, shape: shapes[p.path] }));
  const starts = Object.fromEntries(STARTS.map((w) => [w, localLayout(named, w)]));
  const nearby = { places, shapes, starts };
  drawn.set(district, nearby);
  return nearby;
}

/** The map reader and the full profile of one place, with only its own data. */
export async function PlacePage({ data }: { data: EditorialPlace }) {
  const { place_id: id, parent_place_id: parent, admin_level } = data.place;
  const level = Number(admin_level);
  const district = level === 3 ? parent : level === 2 ? id : undefined;
  const nearby = district ? await nearbyIn(district) : undefined;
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
