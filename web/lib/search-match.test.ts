/**
 * Tests for site search: the matcher on fixtures, then the brief's test table
 * against the index the build actually ships.
 *
 * The fixture half pins the rules (tiers, type words, aliases, ambiguity, what
 * a place-plus-measure query may and may not answer). The real-index half
 * exists because a matcher that passes on hand-written records can still fail
 * on the published ones -- a Nepali name spelt with a candrabindu, a district
 * and a city that share a name, an alias that only Wikidata carries.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ALIAS_TABLE, ALIAS_TARGETS, ALIAS_WORDS, aliasHrefs } from "./search-aliases";
import { loadSearchIndex, resetSearchIndex } from "./search-load";
import {
  coverageText,
  editDistance,
  nearBudget,
  prepare,
  rankPlaces,
  search,
  SECTIONS,
  type Entry,
  type IndexFile,
  type SearchIndex,
} from "./search-match";
import {
  compact,
  fold,
  nepaliBase,
  normalise,
  splitType,
} from "./search-normalize.mjs";

/* ------------------------------------------------------------- fixtures */

const MASK_ALL_LOCAL = 0b1001111; // population, education, households, work, budget

const FIXTURE: Entry[] = [
  { k: "place", t: "Nepal", n: "नेपाल", c: "", h: "/", y: "c", s: MASK_ALL_LOCAL },
  { k: "place", t: "Bagmati", n: "बागमती प्रदेश", c: "", h: "/np/bagmati/", y: "p" },
  {
    k: "place",
    t: "Kathmandu",
    n: "काठमाडौं जिल्ला",
    c: "Bagmati",
    h: "/np/bagmati/kathmandu/",
    y: "d",
    s: MASK_ALL_LOCAL,
  },
  {
    k: "place",
    t: "Kathmandu",
    n: "काठमाण्डौ महानगरपालिका",
    c: "Kathmandu, Bagmati",
    h: "/np/bagmati/kathmandu/kathmandu/",
    y: "m",
    a: ["काठमाडौँ"],
    s: MASK_ALL_LOCAL,
  },
  {
    k: "place",
    t: "Chitawan",
    n: "चितवन जिल्ला",
    c: "Bagmati",
    h: "/np/bagmati/chitawan/",
    y: "d",
    a: ["Chitwan"],
    s: MASK_ALL_LOCAL,
  },
  {
    k: "place",
    t: "Madi",
    n: "मादी नगरपालिका",
    c: "Chitawan, Bagmati",
    h: "/np/bagmati/chitawan/madi/",
    y: "u",
    s: MASK_ALL_LOCAL,
  },
  {
    k: "place",
    t: "Madi",
    n: "मादी गाउँपालिका",
    c: "Kaski, Gandaki",
    h: "/np/gandaki/kaski/madi/",
    y: "r",
    s: MASK_ALL_LOCAL,
  },
  {
    k: "place",
    t: "Humla",
    n: "हुम्ला जिल्ला",
    c: "Karnali",
    h: "/np/karnali/humla/",
    y: "d",
    s: MASK_ALL_LOCAL,
  },
  {
    k: "place",
    t: "Simkot",
    n: "सिमकोट गाउँपालिका",
    c: "Humla, Karnali",
    h: "/np/karnali/humla/simkot/",
    y: "r",
    // No education section on this fixture's page, to test the fallback.
    s: 0b0000001,
  },
  {
    k: "place",
    t: "Balan-Bihul",
    n: "बलान बिहुल गाउँपालिका",
    c: "Saptari, Madhesh",
    h: "/np/madhesh/saptari/balan-bihul/",
    y: "r",
  },
  {
    k: "topic",
    t: "Education",
    n: "शिक्षा",
    c: "4 indicators",
    h: "/topics/education/",
    x: "education",
  },
  {
    k: "indicator",
    t: "Literacy rate",
    n: "साक्षरता दर",
    c: "Education",
    h: "/indicators/literacy-rate/",
    x: "education",
    v: "npdl",
  },
  {
    k: "indicator",
    t: "GDP per capita",
    n: "प्रति व्यक्ति कुल गार्हस्थ उत्पादन",
    c: "Economy",
    h: "/indicators/gdp-per-capita-usd/",
    v: "n",
  },
  {
    k: "indicator",
    t: "Absent population living abroad",
    n: null,
    c: "Labour & Migration",
    h: "/indicators/absent-population-abroad/",
    x: "abroad",
    v: "npdl",
  },
  {
    k: "dataset",
    t: "National Population and Housing Census 2021",
    n: null,
    c: "National Statistics Office",
    h: "/datasets/#nso-nphc-2021",
  },
];

const fixture = prepare({
  sections: SECTIONS.map((s) => s.id),
  defaults: { p: 0b0100001 },
  entries: FIXTURE,
  w: ALIAS_TABLE,
});
// A fixture shaped like the shipped index, everyday words included.
const withWords = (entries: Entry[]) =>
  prepare({
    sections: SECTIONS.map((s) => s.id),
    defaults: {},
    entries,
    w: ALIAS_TABLE,
  });
const hrefs = (q: string, index: SearchIndex = fixture) =>
  search(index, q).results.map((r) => r.href);

describe("normalisation", () => {
  it("folds candrabindu to anusvara and drops zero-width joiners", () => {
    expect(fold("काठमाडौँ")).toBe(fold("काठमाडौं"));
    expect(fold("सिम\u200dकोट")).toBe("सिमकोट");
    expect(normalise("ने\u200cपाल")).toBe("नेपाल");
  });

  it("keeps Devanagari marks while treating punctuation and spacing as one space", () => {
    expect(normalise("Balan-Bihul")).toBe("balan bihul");
    expect(normalise("  Balan   Bihul. ")).toBe("balan bihul");
    expect(compact("BalanBihul")).toBe(compact("Balan-Bihul"));
    // The virama and vowel signs are marks, not punctuation.
    expect(normalise("ओखलढुङ्गा।")).toBe("ओखलढुङ्गा");
  });

  it("is NFC, so decomposed and composed input meet", () => {
    expect(normalise("क़")).toBe(normalise("क\u093c"));
  });

  it("reads a trailing type word longest first, never inside a longer one", () => {
    expect(splitType("simkot rural municipality")).toEqual({
      rest: "simkot",
      type: "rural_municipality",
    });
    expect(splitType("tokha municipality").type).toBe("municipality");
    expect(splitType("lalitpur sub metropolitan city").type).toBe("sub_metropolitan");
    expect(splitType(normalise("ललितपुर उपमहानगरपालिका")).type).toBe(
      "sub_metropolitan",
    );
    expect(splitType(normalise("काठमाडौं महानगरपालिका")).type).toBe("metropolitan");
    expect(splitType(normalise("सिमकोट गाउँपालिका")).type).toBe("rural_municipality");
    // A bare type word is a search for the word.
    expect(splitType("district")).toEqual({ rest: "district", type: null });
  });

  it("strips only the suffix of the place's own type from a Nepali name", () => {
    expect(nepaliBase("सिमकोट गाउँपालिका", "rural_municipality")).toBe("सिमकोट");
    // Wrong type: the name comes back whole rather than reclassified.
    expect(nepaliBase("काठमाण्डौ महानगरपालिका", "sub_metropolitan")).toBe(
      normalise("काठमाण्डौ महानगरपालिका"),
    );
  });
});

describe("ranking", () => {
  it("puts an exact name first, ahead of prefixes and parent-line matches", () => {
    const r = search(fixture, "Humla").results;
    expect(r[0].href).toBe("/np/karnali/humla/");
    // Simkot is in Humla, so it matches on its parent line, but last.
    expect(r.at(-1)!.href).toBe("/np/karnali/humla/simkot/");
  });

  it("shows the type as the label and the parents on the second line", () => {
    const simkot = search(fixture, "Simkot").results[0];
    expect(simkot.badge).toBe("Rural municipality");
    expect(simkot.sub).toBe("Humla District, Karnali Province");
    expect(search(fixture, "Kathmandu District").results[0].sub).toBe(
      "Bagmati Province",
    );
  });

  it("promotes the type a reader names above every other type", () => {
    expect(hrefs("Kathmandu District")[0]).toBe("/np/bagmati/kathmandu/");
    expect(hrefs("kathmandu metropolitan city")[0]).toBe(
      "/np/bagmati/kathmandu/kathmandu/",
    );
    expect(hrefs("Kathmandu metro")[0]).toBe("/np/bagmati/kathmandu/kathmandu/");
    expect(hrefs("काठमाडौं जिल्ला")[0]).toBe("/np/bagmati/kathmandu/");
    expect(search(fixture, "Kathmandu District").ambiguous).toBe(false);
  });

  it("matches a name with its parent", () => {
    const o = search(fixture, "Madi Kaski");
    expect(o.results[0].href).toBe("/np/gandaki/kaski/madi/");
    expect(o.ambiguous).toBe(false);
  });

  it("tolerates punctuation and spacing", () => {
    for (const q of ["Balan Bihul", "balan-bihul", "BalanBihul", "balan  bihul"]) {
      expect(hrefs(q)[0], q).toBe("/np/madhesh/saptari/balan-bihul/");
    }
  });

  it("matches Nepali with or without the type word", () => {
    expect(hrefs("सिमकोट")[0]).toBe("/np/karnali/humla/simkot/");
    expect(hrefs("सिमकोट गाउँपालिका")[0]).toBe("/np/karnali/humla/simkot/");
    expect(hrefs("सिमकोट गाउंपालिका")[0]).toBe("/np/karnali/humla/simkot/");
  });

  it("keeps kinds in order within a tier: topic, indicator, place, dataset", () => {
    expect(search(fixture, "Education").results[0].kind).toBe("topic");
  });
});

describe("ambiguous names", () => {
  it("offers both Kathmandus and chooses neither", () => {
    const o = search(fixture, "Kathmandu");
    expect(o.ambiguous).toBe(true);
    expect(o.results.slice(0, 2).map((r) => r.badge)).toEqual([
      "District",
      "Metropolitan city",
    ]);
    expect(o.note).toMatch(/2 places are called Kathmandu/);
  });

  it("tells namesakes apart by their geographic path", () => {
    const o = search(fixture, "Madi");
    expect(o.ambiguous).toBe(true);
    const subs = o.results.filter((r) => r.title === "Madi").map((r) => r.sub);
    expect(new Set(subs).size).toBe(subs.length);
  });

  it("lets the compare picker act on Enter only for a place named outright", () => {
    expect(rankPlaces(fixture, "Kathmandu").exact).toBe(false);
    expect(rankPlaces(fixture, "Kathmandu district").exact).toBe(true);
    expect(rankPlaces(fixture, "Chitwan").exact).toBe(true);
    expect(rankPlaces(fixture, "Kath").exact).toBe(false);
  });
});

describe("aliases", () => {
  it("finds a place by a published alternative spelling, keeping its own", () => {
    const r = search(fixture, "Chitwan").results[0];
    expect(r.href).toBe("/np/bagmati/chitawan/");
    expect(r.title).toBe("Chitawan");
    expect(r.sub).toMatch(/^Also written Chitwan/);
  });

  it("ranks an exact name above another place's alias", () => {
    // काठमाडौँ is the metropolitan city's alias and the district's own name.
    const r = search(fixture, "काठमाडौं").results;
    expect(r[0].href).toBe("/np/bagmati/kathmandu/");
    expect(r[1].href).toBe("/np/bagmati/kathmandu/kathmandu/");
  });

  it("invents nothing: an unpublished spelling finds no place", () => {
    expect(search(fixture, "Chitaun").results).toEqual([]);
  });
});

describe("place and measure", () => {
  it("opens the section of the place's page when that page has it", () => {
    const index = withWords(
      FIXTURE.map((e) => (e.t === "Simkot" ? { ...e, s: MASK_ALL_LOCAL } : e)),
    );
    const top = search(index, "Simkot literacy").results[0];
    expect(top.href).toBe("/np/karnali/humla/simkot/#education");
    expect(top.kind).toBe("section");
    // Measure first works too.
    expect(hrefs("literacy Simkot", index)[0]).toBe(
      "/np/karnali/humla/simkot/#education",
    );
  });

  it("never sends a reader to a section the page does not have", () => {
    // This fixture's Simkot page has no #education.
    const r = search(fixture, "Simkot literacy").results;
    expect(r.every((x) => !x.href.includes("#education"))).toBe(true);
    expect(r[0].kind).toBe("elsewhere");
    expect(r[0].href).toBe("/indicators/literacy-rate/");
  });

  it("says a national-only measure is not published locally, and invents no value", () => {
    const top = search(fixture, "Simkot GDP per capita").results[0];
    expect(top.kind).toBe("unavailable");
    expect(top.title).toBe("GDP per capita is not published for Simkot");
    expect(top.href).toBe("/indicators/gdp-per-capita-usd/");
    expect(top.sub).toMatch(/Nepal as a whole/);
    expect(`${top.title} ${top.sub}`).not.toMatch(/\d/);
  });

  it("falls back from a missing section to an indicator published at that level", () => {
    const top = search(fixture, "Simkot abroad").results[0];
    expect(top.kind).toBe("elsewhere");
    expect(top.href).toBe("/indicators/absent-population-abroad/");
  });

  it("asks which place when the place is ambiguous", () => {
    const o = search(fixture, "Kathmandu literacy");
    expect(o.ambiguous).toBe(true);
    expect(o.results.slice(0, 2).map((r) => r.href)).toEqual([
      "/np/bagmati/kathmandu/#education",
      "/np/bagmati/kathmandu/kathmandu/#education",
    ]);
    expect(o.results[0].title).toMatch(/\(District\)/);
  });

  it("reads a place's own full name as the place, not a place and a measure", () => {
    expect(search(fixture, "Kathmandu District").results[0].kind).toBe("place");
  });

  it("words coverage from the levels an indicator is published at", () => {
    expect(coverageText("n")).toBe("Nepal as a whole");
    expect(coverageText("np")).toBe("Nepal and its provinces");
    expect(coverageText("npdl")).toBe(
      "Nepal and its provinces, districts and local governments",
    );
  });
});

describe("A vs B", () => {
  it("opens the comparison once both sides resolve to one place", () => {
    const o = search(fixture, "Kathmandu District vs Humla District");
    expect(o.ambiguous).toBe(false);
    expect(o.results).toHaveLength(1);
    expect(o.results[0].href).toBe("/compare/?p=bagmati/kathmandu,karnali/humla");
  });

  it("lets the reader resolve an ambiguous side first", () => {
    const o = search(fixture, "Kathmandu vs Humla");
    expect(o.ambiguous).toBe(true);
    expect(o.results.map((r) => r.href)).toEqual([
      "/compare/?p=bagmati/kathmandu,karnali/humla",
      "/compare/?p=bagmati/kathmandu/kathmandu,karnali/humla",
    ]);
  });

  it("accepts vs., versus and v, in any case", () => {
    for (const q of [
      "Kathmandu District vs. Humla District",
      "Kathmandu District VS Humla District",
      "Kathmandu District v Humla District",
    ]) {
      expect(hrefs(q)[0], q).toBe("/compare/?p=bagmati/kathmandu,karnali/humla");
    }
  });

  it("addresses Nepal as /compare/ does", () => {
    expect(hrefs("Nepal versus Bagmati")[0]).toBe("/compare/?p=nepal,bagmati");
  });

  it("names the side it cannot find", () => {
    const o = search(fixture, "Humla vs Atlantis");
    expect(o.results).toEqual([]);
    expect(o.note).toMatch(/Atlantis/);
  });
});

describe("near spellings", () => {
  it("counts a swapped pair once and gives up above the budget", () => {
    expect(editDistance("dhadng", "dhading", 1)).toBe(1);
    expect(editDistance("hmula", "humla", 1)).toBe(1);
    expect(editDistance("chitaun", "chitawan", 1)).toBe(2);
    expect(nearBudget("humla")).toBe(1);
    expect(nearBudget("simk")).toBe(0);
    expect(nearBudget("kathmanduu")).toBe(2);
  });

  it("offers the closest place and says it is a near spelling", () => {
    const o = search(fixture, "Simkott");
    expect(o.results[0].href).toBe("/np/karnali/humla/simkot/");
    expect(o.results[0].title).toBe("Simkot");
    expect(o.results[0].sub).toMatch(/^Similar spelling/);
    expect(o.note).toMatch(/No place is called “Simkott”/);
    expect(o.ambiguous).toBe(false);
  });

  it("asks between namesakes that are equally near", () => {
    const o = search(fixture, "Kathmandoo");
    expect(o.ambiguous).toBe(true);
    expect(o.results.slice(0, 2).map((r) => r.href)).toEqual([
      "/np/bagmati/kathmandu/",
      "/np/bagmati/kathmandu/kathmandu/",
    ]);
  });

  it("names the published spelling it was near to", () => {
    expect(search(fixture, "Chitwann").results[0].sub).toMatch(
      /^Similar spelling · Also written Chitwan/,
    );
  });

  it("never runs when a name matches exactly or as a prefix", () => {
    expect(search(fixture, "Humla").note).toBeNull();
    expect(search(fixture, "Kath").results.every((r) => !/Similar/.test(r.sub))).toBe(
      true,
    );
  });

  it("leaves short queries alone, and two edits stay too far for a short name", () => {
    expect(search(fixture, "Hmla").results).toEqual([]);
    expect(search(fixture, "Chitaun").results).toEqual([]);
  });

  it("never builds a comparison or a measure answer on a near spelling", () => {
    expect(search(fixture, "Humlaa vs Simkot").results).toEqual([]);
    expect(
      search(fixture, "Simkott literacy").results.map((r) => r.kind),
    ).not.toContain("section");
  });
});

describe("everyday words", () => {
  const LIGHTING: Entry[] = [
    {
      k: "indicator",
      t: "Households by main source of lighting",
      n: null,
      c: "Infrastructure",
      h: "/indicators/households-by-lighting/",
      x: "households",
      v: "npdl",
    },
    {
      k: "indicator",
      t: "Access to electricity",
      n: null,
      c: "Infrastructure",
      h: "/indicators/electricity-access-pct/",
      v: "n",
    },
  ];
  // Humla's page here has population and households sections.
  const withLighting = withWords(
    [...FIXTURE, ...LIGHTING].map((e) => (e.t === "Humla" ? { ...e, s: 0b101 } : e)),
  );

  it("lists the local census indicator before the national series", () => {
    expect(hrefs("electricity", withLighting).slice(0, 2)).toEqual([
      "/indicators/households-by-lighting/",
      "/indicators/electricity-access-pct/",
    ]);
    expect(hrefs("power", withLighting)[0]).toBe("/indicators/households-by-lighting/");
    // The index without the census indicator still finds the national one.
    expect(hrefs("electricity")).toEqual([]);
  });

  it("answers a place and an everyday word from the place's own page", () => {
    expect(hrefs("Humla electricity", withLighting)[0]).toBe(
      "/np/karnali/humla/#households",
    );
  });

  it("finds no everyday word in an index without the table", () => {
    // A copy of the index cached from before the words moved into it.
    const old = prepare([...FIXTURE, ...LIGHTING]);
    // Only the title match is left: no census lighting page by alias.
    expect(hrefs("electricity", old)).toEqual(["/indicators/electricity-access-pct/"]);
  });

  it("matches whole words only, with or without a plural s", () => {
    expect(aliasHrefs("voters")).toEqual(aliasHrefs("voter"));
    expect(aliasHrefs("elections")).toEqual(aliasHrefs("election"));
    expect(aliasHrefs("voter").length).toBeGreaterThan(0);
    expect(aliasHrefs("vot")).toEqual([]);
    expect(aliasHrefs("")).toEqual([]);
  });

  it("keeps a measure named exactly ahead of an alias", () => {
    const index = withWords(
      FIXTURE.map((e) => (e.t === "Simkot" ? { ...e, s: MASK_ALL_LOCAL } : e)),
    );
    const top = search(index, "Simkot budget").results[0];
    expect(top.href).toBe("/np/karnali/humla/simkot/#budget");
    expect(top.title).toMatch(/^Budget · Simkot/);
  });
});

describe("no results", () => {
  it("returns nothing, not a guess", () => {
    const o = search(fixture, "xyzzy");
    expect(o.results).toEqual([]);
    expect(o.ambiguous).toBe(false);
  });

  it("returns nothing for an empty or punctuation-only query", () => {
    expect(search(fixture, "   ").results).toEqual([]);
    expect(search(fixture, "—").results).toEqual([]);
  });
});

describe("loading the index", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetSearchIndex();
  });

  const ok = (body: IndexFile) =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

  it("fetches once however many boxes ask at the same time", async () => {
    const fetchMock = vi.fn(() => ok(FIXTURE));
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([loadSearchIndex(), loadSearchIndex()]);
    expect(a).toBe(b);
    await loadSearchIndex();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an HTTP failure and fetches again on retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 503 }))
      .mockImplementationOnce(() => ok(FIXTURE));
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadSearchIndex()).rejects.toThrow(/503/);
    const index = await loadSearchIndex();
    expect(search(index, "Simkot").results[0].href).toBe("/np/karnali/humla/simkot/");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(loadSearchIndex()).rejects.toThrow(/offline/);
  });

  it("reports a malformed file", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("<html>", { status: 200 }))),
    );
    await expect(loadSearchIndex()).rejects.toThrow();
  });

  it("still reads the bare array an older deploy served", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => ok(FIXTURE)),
    );
    const index = await loadSearchIndex();
    expect(hrefs("Chitwan", index)[0]).toBe("/np/bagmati/chitawan/");
  });
});

/* ------------------------------------------------------- the real index */

const WEB = process.cwd();
const FILE = path.join(WEB, "public", "search-index.json");
const DIST = path.join(WEB, "..", "publish", "dist");
const OUT = path.join(WEB, "out");

type RealFile = {
  sections: string[];
  defaults: Record<string, number>;
  entries: Entry[];
  w: [string[], string[]][];
};
let file: RealFile;
let real: SearchIndex;

beforeAll(() => {
  // A build artefact, not committed. `npm test`'s pretest builds only the
  // compare index, so build this one here if it is missing.
  if (!fs.existsSync(FILE)) {
    execFileSync("node", ["scripts/build-search-index.mjs"], { cwd: WEB });
  }
  file = JSON.parse(fs.readFileSync(FILE, "utf8"));
  real = prepare(file);
});

describe("the shipped index's everyday words", () => {
  it("carries every word, so the page's own JavaScript need not", () => {
    expect(file.w).toEqual(ALIAS_TABLE);
    expect(hrefs("electricity", real)[0]).toBe("/indicators/households-by-lighting/");
  });
});

describe("the brief's test table, against the shipped index", () => {
  it("Kathmandu: the district and the metropolitan city are separate choices", () => {
    const o = search(real, "Kathmandu");
    expect(o.ambiguous).toBe(true);
    expect(o.results.slice(0, 2).map((r) => [r.href, r.badge])).toEqual([
      ["/np/bagmati/kathmandu/", "District"],
      ["/np/bagmati/kathmandu/kathmandu/", "Metropolitan city"],
    ]);
  });

  it("Kathmandu District: the district first", () => {
    const o = search(real, "Kathmandu District");
    expect(o.ambiguous).toBe(false);
    expect(o.results[0].href).toBe("/np/bagmati/kathmandu/");
  });

  it("Kathmandu Metropolitan City: the city first", () => {
    const o = search(real, "Kathmandu Metropolitan City");
    expect(o.ambiguous).toBe(false);
    expect(o.results[0].href).toBe("/np/bagmati/kathmandu/kathmandu/");
  });

  it("Simkot and सिमकोट both lead to Simkot", () => {
    for (const q of ["Simkot", "सिमकोट"]) {
      const o = search(real, q);
      expect(o.ambiguous, q).toBe(false);
      expect(o.results[0].href, q).toBe("/np/karnali/humla/simkot/");
    }
  });

  it("Simkot literacy: Simkot's education section", () => {
    const o = search(real, "Simkot literacy");
    expect(o.ambiguous).toBe(false);
    expect(o.results[0].href).toBe("/np/karnali/humla/simkot/#education");
  });

  it("Chitwan and Chitawan: one district, under its published spelling", () => {
    for (const q of ["Chitwan", "Chitawan"]) {
      const top = search(real, q).results[0];
      expect(top.href, q).toBe("/np/bagmati/chitawan/");
      expect(top.title, q).toBe("Chitawan");
    }
  });

  it("Kathmandu District vs Humla District: the comparison, both selected", () => {
    const o = search(real, "Kathmandu District vs Humla District");
    expect(o.ambiguous).toBe(false);
    expect(o.results.map((r) => r.href)).toEqual([
      "/compare/?p=bagmati/kathmandu,karnali/humla",
    ]);
    // Both paths are places /compare/ can draw.
    const compare = JSON.parse(
      fs.readFileSync(path.join(WEB, "generated", "compare-index.json"), "utf8"),
    ) as { places: [string][] };
    const paths = new Set(compare.places.map((r) => r[0]));
    expect(paths.has("bagmati/kathmandu")).toBe(true);
    expect(paths.has("karnali/humla")).toBe(true);
  });

  it("Simkot GDP per capita: national coverage, no local value", () => {
    const top = search(real, "Simkot GDP per capita").results[0];
    expect(top.kind).toBe("unavailable");
    expect(top.href).toBe("/indicators/gdp-per-capita-usd/");
    expect(`${top.title} ${top.sub}`).not.toMatch(/\d/);
    const gdp = file.entries.find((e) => e.h === "/indicators/gdp-per-capita-usd/")!;
    expect(gdp.v).toBe("n");
  });
});

describe("forgiving search, against the shipped index (audit F12)", () => {
  it("dhadng: Dhading, said to be a near spelling", () => {
    const o = search(real, "dhadng");
    expect(o.results[0].href).toBe("/np/bagmati/dhading/");
    expect(o.results[0].title).toBe("Dhading");
    expect(o.ambiguous).toBe(false);
    expect(o.note).toMatch(/closest spelling/);
  });

  it("voter: the Elections topic and the House of Representatives results", () => {
    const r = hrefs("voter", real);
    expect(r[0]).toBe("/topics/elections/");
    expect(r).toContain("/indicators/hor-fptp-votes-received/");
    for (const q of ["vote", "votes", "election", "turnout"]) {
      expect(hrefs(q, real)[0], q).toBe("/topics/elections/");
    }
  });

  it("electricity: the census lighting indicator, and the World Bank series", () => {
    const r = hrefs("electricity", real);
    expect(r[0]).toBe("/indicators/households-by-lighting/");
    expect(r).toContain("/indicators/electricity-access-pct/");
  });

  it("Dhading electricity: Dhading's households section", () => {
    expect(hrefs("Dhading electricity", real)[0]).toBe(
      "/np/bagmati/dhading/#households",
    );
  });

  it("internet, water, toilet, remittance, migration and grants reach their pages", () => {
    for (const [q, href] of [
      ["internet", "/indicators/households-by-facility/"],
      ["water", "/indicators/households-by-drinking-water/"],
      ["toilet", "/indicators/households-by-toilet/"],
      ["sanitation", "/indicators/households-by-toilet/"],
      ["remittance", "/indicators/remittances-received-usd/"],
      ["migration", "/indicators/absent-population-abroad/"],
      ["grant", "/indicators/federal-transfers-to-local-governments/"],
    ]) {
      expect(hrefs(q, real).slice(0, 3), q).toContain(href);
    }
  });

  it("points every everyday word at a page the index carries", () => {
    const pages = new Set(file.entries.map((e) => e.h));
    for (const h of ALIAS_TARGETS) expect(pages.has(h), h).toBe(true);
    // No word shadows a place: a place name always means the place.
    for (const w of ALIAS_WORDS) {
      expect(
        real.entries.some((p) => p.e.k === "place" && (p.ft === w || p.fa.includes(w))),
        w,
      ).toBe(false);
    }
  });

  it("keeps Devanagari variants, namesakes and comparisons as they were", () => {
    for (const q of ["काठमाडौं", "काठमाडौँ"]) {
      const o = search(real, q);
      expect(o.note, q).toBeNull();
      expect(o.results[0].href, q).toBe("/np/bagmati/kathmandu/");
    }
    const madi = search(real, "Madi");
    expect(madi.ambiguous).toBe(true);
    expect(madi.note).toMatch(/places are called Madi/);
    expect(search(real, "Humla vs Jumla").results.map((r) => r.href)).toEqual([
      "/compare/?p=karnali/humla,karnali/jumla",
    ]);
  });
});

describe("gaps an outside review found, against the shipped index", () => {
  it("KTM, BKT and LTP: the district and the local government the map labels", () => {
    for (const [q, district, local] of [
      ["KTM", "/np/bagmati/kathmandu/", "/np/bagmati/kathmandu/kathmandu/"],
      ["BKT", "/np/bagmati/bhaktapur/", "/np/bagmati/bhaktapur/bhaktapur/"],
      ["LTP", "/np/bagmati/lalitpur/", "/np/bagmati/lalitpur/lalitpur/"],
    ]) {
      const o = search(real, q);
      expect(o.ambiguous, q).toBe(true);
      expect(
        o.results.slice(0, 2).map((r) => r.href),
        q,
      ).toEqual([district, local]);
      expect(o.results[0].sub, q).toMatch(new RegExp(`Also written ${q}`));
    }
  });

  it("Kavre, Nawal E and Nawal W: the districts the map shortens", () => {
    for (const [q, href] of [
      ["Kavre", "/np/bagmati/kavrepalanchok/"],
      ["Nawal E", "/np/gandaki/nawalparasi-east/"],
      ["Nawal W", "/np/lumbini/nawalparasi-west/"],
    ]) {
      const o = search(real, q);
      expect(o.ambiguous, q).toBe(false);
      expect(o.results[0].href, q).toBe(href);
    }
  });

  it("labels exactly the places the map does, and changes no official name", () => {
    const labelled = file.entries.filter((e) => e.l).map((e) => `${e.t}:${e.l}`);
    expect(labelled.sort()).toEqual(
      [
        "Bhaktapur:BKT",
        "Bhaktapur:BKT",
        "Kathmandu:KTM",
        "Kathmandu:KTM",
        "Kavrepalanchok:Kavre",
        "Lalitpur:LTP",
        "Lalitpur:LTP",
        "Nawalparasi East:Nawal E",
        "Nawalparasi West:Nawal W",
      ].sort(),
    );
  });

  it("electricity, drinking water, schools and unemployment in Nepali words", () => {
    for (const [q, href] of [
      ["बिजुली", "/indicators/households-by-lighting/"],
      ["bijuli", "/indicators/households-by-lighting/"],
      ["khanepani", "/indicators/households-by-drinking-water/"],
      ["खानेपानी", "/indicators/households-by-drinking-water/"],
      ["विद्यालय", "/indicators/schools/"],
      ["bidyalaya", "/indicators/schools/"],
      ["berojgari", "/indicators/unemployment-rate/"],
      ["बेरोजगारी", "/indicators/unemployment-rate/"],
    ]) {
      expect(hrefs(q, real)[0], q).toBe(href);
    }
    expect(hrefs("bijuli", real)).toContain("/indicators/electricity-access-pct/");
    // Never employment in place of unemployment.
    expect(hrefs("berojgari", real)).toEqual(["/indicators/unemployment-rate/"]);
  });

  it("inflation and महँगी: the latest monthly figure first", () => {
    for (const q of ["inflation", "mahangi", "महँगी", "महंगी"]) {
      expect(hrefs(q, real)[0], q).toBe("/indicators/cpi-inflation-monthly/");
    }
    expect(hrefs("Nepal inflation", real)[0]).toBe(
      "/indicators/cpi-inflation-monthly/",
    );
  });

  it("district poverty: the poverty indicator, which draws every district", () => {
    for (const q of ["district poverty", "poverty by district", "poverty districts"]) {
      const o = search(real, q);
      expect(o.results[0].href, q).toBe("/indicators/poverty-rate/");
      expect(o.results[0].title, q).toMatch(/by district$/);
    }
    const o = search(real, "district inflation");
    expect(o.results[0].kind).toBe("unavailable");
    expect(o.results[0].title).toMatch(/not published by district/);
  });

  it("a local government and a ward: that local government's ward table", () => {
    const o = search(real, "Budhanilkhantha ward 3");
    expect(o.results[0].href).toBe("/np/bagmati/kathmandu/budhanilkhantha/#wards");
    expect(o.results[0].title).toBe("Ward 3 · Budhanilkhantha");
    expect(o.note).toBeNull();
    for (const q of ["ward 3 Budhanilkhantha", "बुढानिलकण्ठ वडा नं ३"]) {
      expect(hrefs(q, real)[0], q).toBe("/np/bagmati/kathmandu/budhanilkhantha/#wards");
    }
  });

  it("Budhanilkantha ward 3: the nearest spelling, said to be one", () => {
    const o = search(real, "Budhanilkantha ward 3");
    expect(o.results[0].href).toBe("/np/bagmati/kathmandu/budhanilkhantha/#wards");
    expect(o.note).toMatch(/closest spelling, Budhanilkhantha/);
    expect(o.results[0].sub).toMatch(/Similar spelling/);
  });

  it("checks the ward exists, and goes to the city, not the district", () => {
    const missing = search(real, "Budhanilkhantha ward 14");
    expect(missing.results[0].kind).toBe("unavailable");
    expect(missing.results[0].title).toBe("Budhanilkhantha has no Ward 14");
    const ktm = search(real, "Kathmandu ward 32");
    expect(ktm.ambiguous).toBe(false);
    expect(ktm.results[0].href).toBe("/np/bagmati/kathmandu/kathmandu/#wards");
    expect(search(real, "Kathmandu ward 33").results[0].kind).toBe("unavailable");
  });

  it("gives every local government its ward count, and nothing else one", () => {
    const locals = file.entries.filter((e) => e.k === "place" && "msur".includes(e.y!));
    expect(locals).toHaveLength(753);
    for (const e of locals) expect(e.r, e.t).toBeGreaterThan(0);
    expect(locals.reduce((n, e) => n + e.r!, 0)).toBe(6743);
    expect(file.entries.filter((e) => e.r)).toHaveLength(753);
  });

  it("still finds Chitwan and Sudurpashchim", () => {
    expect(hrefs("Chitwan", real)[0]).toBe("/np/bagmati/chitawan/");
    expect(hrefs("Sudurpashchim", real)[0]).toBe("/np/sudur-paschim/");
  });
});

describe("the shipped index", () => {
  it("finds the expenditure page by the label on place profiles", () => {
    for (const q of ["Local spending", "spending", "Local government expenditure"]) {
      expect(search(real, q).results[0].href).toBe(
        "/indicators/local-government-expenditure/",
      );
    }
  });

  const placesJson = () =>
    JSON.parse(fs.readFileSync(path.join(DIST, "places.json"), "utf8")) as {
      place_id: string;
      name_en: string;
      name_ne: string | null;
      place_type: string;
    }[];

  it("carries every place under its published names, unaltered", () => {
    const places = placesJson().filter((p) =>
      [
        "country",
        "province",
        "district",
        "metropolitan",
        "sub_metropolitan",
        "municipality",
        "rural_municipality",
      ].includes(p.place_type),
    );
    const published = new Set(places.map((p) => `${p.name_en}|${p.name_ne ?? ""}`));
    const shipped = file.entries.filter((e) => e.k === "place");
    expect(shipped).toHaveLength(838);
    for (const e of shipped)
      expect(published.has(`${e.t}|${e.n ?? ""}`), e.t).toBe(true);
  });

  it("carries only aliases a source publishes for that same place", () => {
    const names = JSON.parse(
      fs.readFileSync(path.join(DIST, "place_names.json"), "utf8"),
    ) as { place_id: string; name: string }[];
    const byId = new Map(placesJson().map((p) => [p.place_id, p]));
    const published = new Set(
      names.map((n) => `${byId.get(n.place_id)?.name_en}|${n.name.trim()}`),
    );
    const withAliases = file.entries.filter((e) => e.a?.length);
    // Chitwan is Wikidata's spelling of the district the NSO and OCHA spell
    // Chitawan. If this alias disappears, the test table's row goes with it.
    expect(withAliases.find((e) => e.t === "Chitawan")?.a).toContain("Chitwan");
    for (const e of withAliases) {
      for (const a of e.a!)
        expect(published.has(`${e.t}|${a}`), `${e.t} ← ${a}`).toBe(true);
    }
  });

  it("points every dataset at its own catalogue entry", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(DIST, "manifest.json"), "utf8"),
    ) as { sources: { dataset_id: string }[] };
    const datasets = file.entries.filter((e) => e.k === "dataset");
    expect(datasets.map((e) => e.h).sort()).toEqual(
      manifest.sources.map((s) => `/datasets/#${s.dataset_id}`).sort(),
    );
  });

  it("knows a section list identical to the matcher's", () => {
    expect(file.sections).toEqual(SECTIONS.map((s) => s.id));
  });

  it("never names a section a built place page lacks (when out/ exists)", () => {
    // Runs after `npm run build`. CI runs the tests before the build, so there
    // it skips; locally it is the check that the masks match the pages.
    if (!fs.existsSync(path.join(OUT, "np", "index.html"))) return;
    const pages = new Map(real.entries.map((p) => [p.e.h, p]));
    let checked = 0;
    for (const p of real.entries) {
      if (p.e.k !== "place") continue;
      const href = p.type === "country" ? "/np/" : p.e.h;
      const html = fs.readFileSync(path.join(OUT, href, "index.html"), "utf8");
      for (const s of SECTIONS) {
        expect(html.includes(`id="${s.id}"`), `${href}#${s.id}`).toBe(
          p.sections.has(s.id),
        );
      }
      checked++;
    }
    expect(checked).toBe(838);
    expect(pages.size).toBeGreaterThan(838);
  });

  it("finds each catalogue entry a dataset result points at (when out/ exists)", () => {
    const html = path.join(OUT, "datasets", "index.html");
    if (!fs.existsSync(html)) return;
    const page = fs.readFileSync(html, "utf8");
    for (const e of file.entries.filter((x) => x.k === "dataset")) {
      expect(page.includes(`id="${e.h.split("#")[1]}"`), e.h).toBe(true);
    }
  });
});

describe("place questions", () => {
  it("routes English and Nepali questions through the published sections", () => {
    for (const q of [
      "What is the population of Simkot?",
      "How many people live in Simkot?",
      "सिमकोटको जनसंख्या कति छ?",
    ]) {
      expect(hrefs(q)[0]).toBe(hrefs("population Simkot")[0]);
    }
    expect(search(fixture, "What is the population of Kathmandu?").ambiguous).toBe(
      true,
    );
    expect(hrefs("Which district has the highest literacy rate?")[0]).toBe(
      "/indicators/literacy-rate/#districts",
    );
  });
  it("keeps ambiguous place comparisons open to selection", () => {
    expect(hrefs("Compare Kathmandu and Simkot")).toEqual(hrefs("Kathmandu vs Simkot"));
  });
});

it("finds profile summaries using the terms people see on the page", () => {
  for (const [query, section] of [
    ["Simkot members abroad", "abroad"],
    ["How many households are there in Simkot?", "households"],
    ["Simkot piped water", "households"],
    ["Simkot employment", "work"],
  ]) {
    expect(hrefs(query, real)[0]).toBe("/np/karnali/humla/simkot/#" + section);
  }
  expect(hrefs("पोखरा र सिमकोटको तुलना", real)).toEqual(
    hrefs("Pokhara vs Simkot", real),
  );
});
