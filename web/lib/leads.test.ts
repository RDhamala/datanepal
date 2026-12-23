import { describe, expect, it } from "vitest";
import home from "@/generated/home.json";
import locals from "@/generated/home-local.json";
import wide from "@/generated/leads.json";
import narrow from "@/generated/leads-local.json";
import { groupTopics } from "@/lib/group-topics";
import { leadIds, leadOf } from "@/lib/leads";

describe("the figure beside a table with no single figure", () => {
  it("covers every ranked topic", () => {
    for (const t of groupTopics) expect(leadIds).toContain(t.id);
  });

  it("names a group and a share for all 838 places", () => {
    for (const [places, leads] of [
      [home, wide],
      [locals, narrow],
    ] as const)
      for (const p of places)
        for (const id of leadIds) {
          const lead = leadOf(leads, p.id, id);
          expect(lead?.name, p.path + " " + id).toBeTruthy();
          expect(lead?.name).not.toMatch(/^(Others?|Not stated)$/);
          expect(parseFloat(lead!.share)).toBeGreaterThan(0);
          expect(parseFloat(lead!.share)).toBeLessThanOrEqual(100);
        }
  });

  // 14,911,027 of 29,164,578, and 23,677,744, in the census's own tables.
  it("matches the published national shares", () => {
    const nepal = home.find((p) => p.level === 0)!.id;
    expect(leadOf(wide, nepal, "age_sex")).toEqual({ name: "Women", share: "51.1%" });
    expect(leadOf(wide, nepal, "population_by_religion")).toEqual({
      name: "Hindu",
      share: "81.2%",
    });
  });
});
