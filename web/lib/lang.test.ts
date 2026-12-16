import { describe, expect, it } from "vitest";
import { langOf, scriptAttrs } from "./lang";

describe("langOf", () => {
  it("marks Devanagari on an English page and leaves Latin to inherit", () => {
    expect(langOf("धादिङ")).toBe("ne");
    expect(langOf("Dhading")).toBeUndefined();
  });

  it("leaves dashes and non-strings alone", () => {
    expect(langOf("—")).toBeUndefined();
    expect(langOf(42)).toBeUndefined();
  });

  it("adds the Devanagari font class only for Nepali text", () => {
    expect(scriptAttrs("Parsa", "x")).toEqual({ lang: undefined, className: "x" });
    expect(scriptAttrs("पर्सा", "x")).toEqual({ lang: "ne", className: "ne x" });
  });
});
