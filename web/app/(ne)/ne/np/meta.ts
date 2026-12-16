import type { Metadata } from "next";
import { populationOf, type Place } from "@/lib/data";
import { numbersFor, say } from "@/lib/i18n";
import { nameIn } from "@/lib/i18n/paths";

/** Title and description for a Nepali-edition place page. */
export async function placeMetaNe(place: Place): Promise<Metadata> {
  const N = numbersFor("ne");
  const name = nameIn(place, "ne");
  const pop = await populationOf(place);
  return {
    title: name,
    description: pop
      ? say("ne", "placeMeta", name, N.int(pop.total), N.year(pop.period))
      : name,
  };
}

export const FRAME = { maxWidth: 760, maxHeight: 600 };
