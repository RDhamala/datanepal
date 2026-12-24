import { expect, it } from "vitest";
import { places } from "./data";
import { hrefOf } from "./editorial";
import { pictures } from "./share-card";
import { picturePath } from "./share";

it("draws a place with the longest name and one with the smallest district", async () => {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const cards = await pictures();
  for (const name of ["Diktel Rupakot Majhuwagadhi", "Bhaktapur"]) {
    const place = all.find((p) => p.name_en === name)!;
    const picture = await cards.get(picturePath(hrefOf(place, byId)))!();
    expect([...picture.subarray(0, 3)], name).toEqual([0xff, 0xd8, 0xff]);
  }
}, 20_000);
