/*
  Everyday words for what the site publishes under an official name.

  The 21 December 2026 pre-launch audit (F12) watched naive readers type
  "voter" and get nothing, although the House of Representatives results are
  published, and type "electricity" and get only the national World Bank
  series, although the census counts households lit by electricity in every
  district and local government. The site's titles are the publishers' own
  ("Households by main source of lighting"); the words people search with are
  not.

  Each entry maps a reader's word to pages the site already builds, in the
  order a reader asking that word most likely wants them. A target is a page,
  never a value, and every href is held against the shipped search index by
  search-match.test.ts, so renaming an indicator fails the tests instead of
  quietly pointing a word at nothing.

  Words are matched whole, after the same normalisation as everything else in
  search, and a trailing plural "s" is tried off. They are English only: the
  site is published in English (ADR-0014), and the Nepali names of indicators
  already match as published.

  This table is about vocabulary, not place names. Place names are never
  aliased here; a place's alternative spellings come only from sources that
  publish them (publishedAliases in search-normalize.mjs).
*/

import { normalise } from "./search-normalize.mjs";

const ELECTIONS = [
  "/topics/elections/",
  "/indicators/hor-fptp-elected-member/",
  "/indicators/hor-fptp-votes-received/",
  "/indicators/hor-fptp-seats-won/",
  "/indicators/hor-pr-vote-share-pct/",
  "/indicators/hor-pr-votes-received/",
];

// The census lighting indicator first: it is the one published for every
// district and local government, and the one a place's page draws.
const ELECTRICITY = [
  "/indicators/households-by-lighting/",
  "/indicators/electricity-access-pct/",
];

const INTERNET = [
  "/indicators/households-by-facility/",
  "/indicators/internet-users-pct/",
  "/indicators/mobile-subscriptions-per100/",
];

const WATER = ["/indicators/households-by-drinking-water/"];

const TOILET = ["/indicators/households-by-toilet/"];

const REMITTANCE = [
  "/indicators/remittances-received-usd/",
  "/indicators/remittances-percent-gdp/",
  "/indicators/absent-population-abroad/",
];

const MIGRATION = [
  "/indicators/absent-population-abroad/",
  "/indicators/absent-population-by-country/",
  "/indicators/absent-population-by-reason/",
  "/topics/labour/",
];

const BUDGET = [
  "/indicators/federal-transfers-to-local-governments/",
  "/indicators/local-government-expenditure/",
  "/topics/government/",
];

const COOKING = [
  "/indicators/households-by-cooking-fuel/",
  "/indicators/clean-cooking-fuel-access-pct/",
];

const WORK = [
  "/indicators/population-by-industry/",
  "/indicators/population-by-employment-status/",
  "/indicators/population-by-economic-activity/",
];

const TABLE: [string[], string[]][] = [
  [
    [
      "voter",
      "vote",
      "voting",
      "turnout",
      "voter turnout",
      "election",
      "election result",
      "ballot",
      "parliament",
      "member of parliament",
      "candidate",
      "party",
      "parties",
      "political party",
      "political parties",
      "seat",
    ],
    ELECTIONS,
  ],
  [
    [
      "electricity",
      "electric",
      "electrification",
      "power",
      "power supply",
      "grid",
      "light",
    ],
    ELECTRICITY,
  ],
  [
    [
      "internet",
      "online",
      "broadband",
      "wifi",
      "mobile",
      "mobile phone",
      "phone",
      "smartphone",
      "telephone",
      "computer",
      "laptop",
    ],
    INTERNET,
  ],
  [["water", "tap water", "drinking", "safe water"], WATER],
  [["toilet", "sanitation", "latrine", "bathroom"], TOILET],
  [["remittance", "remit", "money sent home"], REMITTANCE],
  [
    [
      "migration",
      "migrant",
      "migrant worker",
      "emigration",
      "foreign employment",
      "working abroad",
    ],
    MIGRATION,
  ],
  [
    [
      "budget",
      "grant",
      "federal grant",
      "transfer",
      "fiscal transfer",
      "federal transfer",
      "expenditure",
    ],
    BUDGET,
  ],
  [
    [
      "health post",
      "hospital",
      "clinic",
      "health centre",
      "health center",
      "health facility",
    ],
    ["/indicators/health-facilities/"],
  ],
  [
    [
      "food prices",
      "food price",
      "rice price",
      "price of rice",
      "market prices",
      "vegetable prices",
      "cooking oil price",
    ],
    ["/indicators/retail-food-price/"],
  ],
  [["poverty", "poor", "poverty line", "poverty rate"], ["/indicators/poverty-rate/"]],
  [
    [
      "disaster",
      "flood",
      "landslide",
      "earthquake",
      "fire",
      "lightning",
      "storm",
      "bipad",
      "houses destroyed",
    ],
    ["/indicators/disaster-deaths/"],
  ],
  [["rain", "rainfall", "monsoon", "precipitation"], ["/indicators/rainfall-annual/"]],
  [["cooking", "firewood", "lpg", "cooking gas"], COOKING],
  [["job", "occupation", "farming", "farmer", "self employed"], WORK],
  [
    ["land ownership", "women property", "property", "house ownership"],
    [
      "/indicators/households-by-female-property/",
      "/indicators/households-by-house-ownership/",
    ],
  ],
];

const BY_WORD = new Map<string, string[]>();
for (const [words, hrefs] of TABLE) {
  for (const w of words) BY_WORD.set(normalise(w), hrefs);
}

/** Every word in the table, normalised. Exposed for tests. */
export const ALIAS_WORDS: string[] = [...BY_WORD.keys()];

/** Every page the table points at. Exposed for tests. */
export const ALIAS_TARGETS: string[] = [...new Set(TABLE.flatMap(([, h]) => h))];

/**
 * The pages an everyday word stands for, best first, or [] if it is not one.
 * `text` should already be normalised.
 */
export function aliasHrefs(text: string): string[] {
  if (!text) return [];
  return (
    BY_WORD.get(text) ??
    (text.endsWith("s") ? BY_WORD.get(text.slice(0, -1)) : undefined) ??
    []
  );
}
