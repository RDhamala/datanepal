import { describe, expect, it } from "vitest";
import { langOf, scriptAttrs } from "./lang";

describe("langOf", () => {
  it("marks Devanagari on an English page and leaves Latin to inherit", () => {
    expect(langOf("धादिङ")).toBe("ne");
    expect(langOf("Dhading")).toBeUndefined();
  });

  it("flips on a Nepali page: Latin is the marked exception", () => {
    expect(langOf("धादिङ जिल्ला", "ne")).toBeUndefined();
    expect(langOf("Shuklaphanta", "ne")).toBe("en");
  });

  it("leaves digits, dashes and non-strings alone", () => {
    expect(langOf("२,९१,६४,५७८", "ne")).toBeUndefined();
    expect(langOf("—", "ne")).toBeUndefined();
    expect(langOf(42, "ne")).toBeUndefined();
  });

  it("adds the Devanagari font class only for Nepali text", () => {
    expect(scriptAttrs("Parsa", "x", "ne")).toEqual({ lang: "en", className: "x" });
    expect(scriptAttrs("पर्सा", "x")).toEqual({ lang: "ne", className: "ne x" });
  });
});
