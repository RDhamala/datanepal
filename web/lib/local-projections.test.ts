/** Local projections, against figures read off NSO's own website. */

import { describe, expect, it } from "vitest";
import { indicators, observations, places } from "./data";
import { localOutlookFor, LOCAL_PROJECTION_YEARS } from "./local-projections";
import { projectionsFor } from "./projections";

describe("local population projections", () => {
  it("covers exactly the 753 local governments, to 2036 and no further", async () => {
    const found = (
      await Promise.all(
        (await places()).map(
          async (p) => [p.place_type, await localOutlookFor(p.place_id)] as const,
        ),
      )
    ).filter(([, o]) => o);
    expect(found).toHaveLength(753);
    expect(found.some(([type]) => ["province", "district"].includes(type))).toBe(false);
    for (const [, o] of found)
      expect(o!.years.map((y) => y.year)).toEqual(LOCAL_PROJECTION_YEARS);
  });

  it("gives a local government its own figures and no district's", async () => {
    const all = await places();
    const syangja = all.find(
      (p) => p.place_type === "district" && p.slug === "syangja",
    )!;
    const biruwa = all.find(
      (p) => p.parent_place_id === syangja.place_id && p.slug.startsWith("biruwa"),
    )!;
    expect((await localOutlookFor(biruwa.place_id))!.first.people).toBe(10_473);
    expect(await projectionsFor(biruwa.place_id)).toBeNull();
  });

  it("never reaches a generic accessor or a page of its own", async () => {
    const id = "projected_household_population";
    expect((await observations()).some((o) => o.indicator_id === id)).toBe(false);
    expect((await indicators()).some((i) => i.indicator_id === id)).toBe(false);
  });
});
