import { describe, expect, it } from "vitest";
import {
  CUSTOMS_EXPORTS,
  CUSTOMS_IMPORTS,
  customsSplitFor,
  topParts,
} from "./customs-trade";

describe("customs trade by partner and chapter", () => {
  it("splits the newest year so far, both ways, to one whole", async () => {
    for (const id of [CUSTOMS_IMPORTS, CUSTOMS_EXPORTS]) {
      const split = await customsSplitFor(id);
      expect(split).not.toBeNull();
      expect(split!.label).toMatch(/^first \d+ months? of FY \d{4}\/\d{2}$/);
      expect(split!.status).toBe("provisional");
      expect(split!.partners.length).toBeGreaterThan(100);
      expect(split!.chapters.length).toBeGreaterThan(90);
      // India is Nepal's largest partner both ways in every year Customs publishes.
      expect(split!.partners[0].memberId).toBe("in");
    }
  });

  it("pools what is not in the top, keeping the whole", () => {
    const parts = [5, 4, 3, 2, 1].map((v) => ({
      memberId: `p${v}`,
      name: `P${v}`,
      value: v,
    }));
    const top = topParts(parts, 2, "Rest");
    expect(top.map((p) => p.name)).toEqual(["P5", "P4", "Rest"]);
    expect(top.reduce((n, p) => n + p.value, 0)).toBe(15);
    expect(topParts(parts, 4, "Rest")).toHaveLength(5);
  });
});
