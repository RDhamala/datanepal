/** Moves within Nepal, against NSO's published national figures. */

import { describe, expect, it } from "vitest";
import { country, observations, places, provinces } from "./data";
import { exchanges, largestFirst, movesFor } from "./moves";
import { LOCAL_TYPES } from "./place";

const sum = (parts: { people: number }[]) => parts.reduce((n, p) => n + p.people, 0);

describe("moves within Nepal", () => {
  it("matches the census's own national counts", async () => {
    const np = (await movesFor((await country())!.place_id))!;
    expect(np.people).toBe(29_164_578);
    expect(np.moved.all).toBe(8_437_090);
    expect(np.rate).toBeCloseTo(28.93, 2);
    // Born elsewhere is another measure, not another count of the same people.
    expect(np.bornElsewhere).toBe(8_302_938);
    expect(largestFirst(np.reasons)[0]).toMatchObject({
      id: "marriage",
      people: 3_156_402,
    });
  });

  it("covers every current place, with every split summing to its total", async () => {
    const all = await places();
    const wanted = all.filter((p) =>
      ["country", "province", "district", ...LOCAL_TYPES].includes(p.place_type),
    );
    expect(wanted).toHaveLength(1 + 7 + 77 + 753);
    for (const p of wanted) {
      const m = (await movesFor(p.place_id))!;
      expect(m, p.slug).toBeTruthy();
      expect(sum(m.homes), p.slug).toBe(m.people);
      for (const parts of [m.provinces, m.reasons, m.stays])
        expect(sum(parts), p.slug).toBe(m.moved.all);
      expect(m.moved.women + m.moved.men, p.slug).toBe(m.moved.all);
      for (const r of m.reasons) expect(r.women + r.men, p.slug).toBe(r.people);
      expect(m.rate, p.slug).toBeCloseTo((100 * m.moved.all) / m.people, 6);
    }
  });

  it("balances what provinces gained from and lost to one another", async () => {
    const rows = await Promise.all(
      (await provinces()).map(async (p) => ({
        name: p.name_en,
        moves: (await movesFor(p.place_id))!,
      })),
    );
    const flows = exchanges(rows);
    expect(flows.reduce((n, f) => n + f.came - f.left, 0)).toBe(0);
    expect(flows.find((f) => f.province === "Bagmati")).toEqual({
      province: "Bagmati",
      came: 960_414,
      left: 269_132,
    });
  });

  it("keeps its tables off the generic charts", async () => {
    const ids = new Set((await observations()).map((o) => o.indicator_id));
    for (const id of [
      "moved_within_nepal_rate",
      "population_by_former_home",
      "movers_by_reason",
      "movers_by_former_province",
      "movers_by_length_of_stay",
      "population_by_birthplace",
    ])
      expect(ids.has(id), id).toBe(false);
  });

  it("puts remainders last, however large", () => {
    const part = (id: string, people: number) => ({ id, name: id, people });
    expect(
      largestFirst([
        part("not_stated", 9),
        part("work", 1),
        part("other", 8),
        part("study", 2),
      ]).map((p) => p.id),
    ).toEqual(["study", "work", "other", "not_stated"]);
  });
});
