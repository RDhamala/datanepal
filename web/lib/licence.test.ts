import { describe, expect, it } from "vitest";
import { manifest } from "./data";
import { requiredCredit } from "./licence";

describe("requiredCredit", () => {
  it("gives ADB's KIDB citation with the access date", () => {
    expect(requiredCredit({ licence: "adb-kidb-terms", retrieved: "2026-12-21" })).toBe(
      "Asian Development Bank: Key Indicators Database Online (https://kidb.adb.org), accessed 2026-12-21",
    );
  });

  it("asks nothing extra of a licence without its own wording", () => {
    expect(
      requiredCredit({ licence: "cc-by-4.0", retrieved: "2026-12-21" }),
    ).toBeNull();
  });

  it("covers every published source acquired under ADB's terms", () => {
    const adb = manifest().sources.filter((s) => s.licence === "adb-kidb-terms");
    expect(adb.length).toBeGreaterThan(0);
    for (const s of adb) expect(requiredCredit(s)).toContain("kidb.adb.org");
  });
});
