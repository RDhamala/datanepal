import { describe, expect, it } from "vitest";
import { PHRASES, STRINGS } from "./dict";
import { numbersFor, reviewStatus, say, t, toDevanagariDigits } from "./index";
import type { Unit } from "../types";
import { units } from "../data";

const DEVANAGARI = /[ऀ-ॿ]/;
const LATIN_WORD = /[A-Za-z]{2,}/;
// Latin that may legitimately sit inside a Nepali string.
const ALLOWED_LATIN = /\b(MIT|OCHA|English|CSV)\b/g;

const ne = numbersFor("ne");
const en = numbersFor("en");

const unit = (u: Partial<Unit>): Unit => ({
  unit_id: "x",
  unit_kind: "count",
  symbol: null,
  name_en: "x",
  currency_code: null,
  price_basis: null,
  ...u,
});

/*
  numbers.ts reproduces ICU's ne-NP output instead of asking for it, because
  a browser with a slim ICU build has no ne-NP data and would hydrate English
  over the static Devanagari. Node has full ICU, so here it is the oracle.
*/
describe("Nepali numbers match ICU's ne-NP", () => {
  const icu = (o: Intl.NumberFormatOptions) => new Intl.NumberFormat("ne-NP", o);
  const compact = icu({ notation: "compact", maximumFractionDigits: 1 });
  const int = icu({ maximumFractionDigits: 0 });
  const fixed1 = icu({ minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fixed2 = icu({ minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Every power of ten and its edges, plus values that round across a word.
  const values = [0, 0.04, 0.05, 0.5, 1.005, 2.675, 12.34, 999.96];
  for (let k = 0; k <= 16; k++) {
    const p = 10 ** k;
    values.push(p, p - 1, p * 0.9995, p * 1.2345, p * 9.9949, p * 9.995);
  }
  // And a deterministic spread of ordinary figures.
  let seed = 7;
  for (let i = 0; i < 2000; i++) {
    seed = (seed * 48271) % 2147483647;
    values.push((seed / 2147483647) * 10 ** (i % 12));
  }
  const all = [...values, ...values.filter((v) => v >= 1).map((v) => -v)];

  it("compact", () => {
    for (const v of all) expect([v, ne.compact(v)]).toEqual([v, compact.format(v)]);
  });
  it("whole numbers", () => {
    for (const v of all.filter((v) => Math.abs(v) >= 1))
      expect([v, ne.int(v)]).toEqual([v, int.format(Math.round(v))]);
  });
  it("fixed decimals", () => {
    for (const v of all) {
      expect([v, ne.fixed(v, 1)]).toEqual([v, fixed1.format(v)]);
      expect([v, ne.fixed(v, 2)]).toEqual([v, fixed2.format(v)]);
    }
  });
});

describe("Nepali numbers", () => {
  it("groups in lakhs and crores with Devanagari digits", () => {
    expect(ne.int(29164578)).toBe("२,९१,६४,५७८");
    expect(ne.int(862400)).toBe("८,६२,४००");
    expect(ne.int(396)).toBe("३९६");
  });

  it("writes compact figures in हजार, लाख, करोड and अरब, unbroken", () => {
    // Intl joins with a no-break space, so "८.६ लाख" never wraps apart.
    expect(ne.compact(8624)).toBe("८.६\u00a0हजार");
    expect(ne.compact(862400)).toBe("८.६\u00a0लाख");
    expect(ne.compact(29164578)).toBe("२.९\u00a0करोड");
    expect(ne.compact(1.4e9)).toBe("१.४\u00a0अरब");
  });

  it("never groups a year", () => {
    expect(ne.year(2021)).toBe("२०२१");
    expect(ne.year("2023")).toBe("२०२३");
  });

  it("keeps fixed decimals", () => {
    expect(ne.fixed(75.8, 1)).toBe("७५.८");
    expect(ne.fixed(3, 1)).toBe("३.०");
  });

  it("orders in words, then with औँ", () => {
    expect(ne.ordinal(1)).toBe("पहिलो");
    expect(ne.ordinal(3)).toBe("तेस्रो");
    expect(ne.ordinal(109)).toBe("१०९औँ");
  });

  it("formats units the way English does, in Devanagari", () => {
    expect(ne.withUnit(75.8, unit({ unit_kind: "ratio", symbol: "%" }))).toBe("७५.८%");
    expect(
      ne.withUnit(
        200.4,
        unit({ unit_kind: "area", symbol: "km²", symbol_ne: "वर्ग किमी" }),
      ),
    ).toBe("२०० वर्ग किमी");
    expect(
      ne.withUnit(
        71.2,
        unit({ unit_kind: "duration", symbol: "yr", symbol_ne: "वर्ष" }),
      ),
    ).toBe("७१.२ वर्ष");
  });

  it("puts the number where the catalog's {n} says", () => {
    const u = unit({
      unit_kind: "ratio",
      symbol: "/1000 live births",
      symbol_ne: "प्रति १००० जीवित जन्ममा {n}",
    });
    expect(ne.withUnit(25.1, u)).toBe("प्रति १००० जीवित जन्ममा २५.१");
  });

  it("refuses a word symbol with no Nepali form instead of printing English", () => {
    expect(() =>
      ne.withUnit(
        71.2,
        unit({ unit_id: "years", unit_kind: "duration", symbol: "yr" }),
      ),
    ).toThrow(/years.*no Nepali form/);
  });

  it("leaves English output exactly as lib/format produced it", () => {
    expect(en.int(29164578)).toBe("29,164,578");
    expect(en.compact(29164578)).toBe("29.2M");
    expect(en.ordinal(109)).toBe("109th");
    expect(en.year(2021)).toBe("2021");
  });

  it("converts stray Latin digits", () => {
    expect(toDevanagariDigits("2021-22")).toBe("२०२१-२२");
  });
});

describe("published units", () => {
  it("every one formats on the Nepali edition, in Devanagari digits", async () => {
    const all = await units();
    expect(all.length).toBe(21);
    for (const u of all) {
      expect(u.name_ne, u.unit_id).toMatch(DEVANAGARI);
      const out = ne.withUnit(1234.5, u);
      expect(out, u.unit_id).not.toMatch(/[0-9]/);
      expect(out, u.unit_id).not.toContain("{n}");
    }
  });

  it("reads the catalog's word order", async () => {
    const byId = new Map((await units()).map((u) => [u.unit_id, u]));
    expect(ne.withUnit(25.1, byId.get("per_1000_live_births"))).toBe(
      "प्रति १००० जीवित जन्ममा २५.१",
    );
    expect(ne.withUnit(26, byId.get("percent_gdp"))).toBe("जीडीपीको २६.०%");
    expect(ne.withUnit(71.2, byId.get("years"))).toBe("७१.२ वर्ष");
    expect(ne.withUnit(200.4, byId.get("sq_km"))).toBe("२०० वर्ग किमी");
  });
});

describe("dictionary", () => {
  it("has Nepali text in every Nepali string, and none in the English", () => {
    for (const [key, e] of Object.entries(STRINGS)) {
      if (key === "edition.switchTo") continue; // each names the other edition
      expect(e.ne, key).toMatch(DEVANAGARI);
      expect(e.en, key).not.toMatch(DEVANAGARI);
    }
  });

  it("has no stray English words in the Nepali", () => {
    for (const [key, e] of Object.entries(STRINGS)) {
      if (key === "edition.switchTo") continue;
      expect(e.ne.replace(ALLOWED_LATIN, ""), key).not.toMatch(LATIN_WORD);
    }
    for (const [key, p] of Object.entries(PHRASES)) {
      for (const s of p.samples) {
        const out = (p.ne as (...a: unknown[]) => string)(...s.ne);
        expect(out.replace(ALLOWED_LATIN, ""), key).not.toMatch(LATIN_WORD);
        expect(out, key).not.toMatch(/[0-9]/);
      }
    }
  });

  it("uses no em-dashes in either edition", () => {
    for (const e of Object.values(STRINGS)) {
      expect(e.en).not.toContain("—");
      expect(e.ne).not.toContain("—");
    }
  });

  it("renders every phrase sample without leaving a placeholder", () => {
    for (const [key, p] of Object.entries(PHRASES)) {
      for (const s of p.samples) {
        for (const loc of ["en", "ne"] as const) {
          const out = (p[loc] as (...a: unknown[]) => string)(...s[loc]);
          expect(out, key).not.toMatch(/undefined|NaN|\$\{/);
        }
      }
    }
  });

  it("keeps the English edition's existing sentences", () => {
    expect(say("en", "rank", "109th", "753", "local governments")).toBe(
      "109th of 753 local governments",
    );
    expect(say("en", "gapNational", "", "same")).toBe("Matches the national figure");
    expect(t("en", "nav.places")).toBe("Places");
  });

  it("puts Nepali in Nepali order", () => {
    expect(
      say("ne", "rank", ne.ordinal(109), ne.int(753), t("ne", "peers.local")),
    ).toBe("७५३ स्थानीय तहमध्ये १०९औँ");
  });

  it("reports how much is reviewed", () => {
    const s = reviewStatus();
    expect(s.total).toBe(Object.keys(STRINGS).length + Object.keys(PHRASES).length);
    expect(s.ready).toBe(s.reviewed === s.total);
  });
});
