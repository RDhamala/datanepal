import { describe, expect, it } from "vitest";
import { places } from "./data";
import { outline } from "./outline";

describe("outline", () => {
  it("gives a vowel sign its own room after the letter it follows", () => {
    // resvg gave the pair only the first letter's width.
    const [pair, letter, sign] = ["पा", "प", "ा"].map((s) => outline(s).width);
    expect(letter).toBeGreaterThan(0);
    expect(pair).toBeGreaterThan(letter + sign / 4);
  });

  it("joins letters rather than setting them side by side", () => {
    expect(outline("त्र").width).toBeLessThan(outline("त").width + outline("र").width);
  });

  it("has a shape for every letter of every place name", async () => {
    for (const p of await places()) {
      expect(outline(p.name_en, "serif").width, p.name_en).toBeGreaterThan(0);
      if (p.name_ne) expect(outline(p.name_ne).width, p.name_ne).toBeGreaterThan(0);
    }
  });

  it("refuses a letter the fonts lack", () => {
    expect(() => outline("漢")).toThrow("No letter shape");
  });
});
