import { describe, expect, it } from "vitest";
import { metaDescription } from "./site";

describe("metaDescription", () => {
  it("leaves a short description alone", () => {
    expect(
      metaDescription("Share of people aged 5 and over who can read and write."),
    ).toBe("Share of people aged 5 and over who can read and write.");
  });

  it("cuts at the last whole sentence that fits", () => {
    const text =
      "Schools teaching any of grades 1 to 12 that reported to the school census at the start of the year. Early childhood centres on their own are not counted, and neither are monasteries.";
    const out = metaDescription(text);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out).toBe(
      "Schools teaching any of grades 1 to 12 that reported to the school census at the start of the year.",
    );
  });

  it("falls back to a word boundary with an ellipsis", () => {
    const out = metaDescription("word ".repeat(60).trim());
    expect(out.length).toBeLessThanOrEqual(161);
    expect(out.endsWith("word…")).toBe(true);
  });
});
