/**
 * Every interface string on the site, in both editions (ADR-0012).
 *
 * The Nepali was drafted by Claude and has not been read by a fluent reader.
 * Each entry says so with `reviewed: false`. The Nepali edition stays a
 * preview (noindex, out of the sitemap, unlinked) until every flag here is
 * true; flipping the last one is the launch. `npm run i18n:review` writes
 * the whole dictionary, with rendered examples of every phrase, to
 * docs/i18n/ne-review.md for that reader.
 *
 * Rules for the reviewer and for anyone adding an entry:
 *
 * - `ne` is required by the type, so a string with no Nepali does not
 *   compile. There is no fallback to English.
 * - Names of places, parties and organisations never appear here. They come
 *   from the data's `name_ne`, and a missing one is shown as missing.
 * - Computed sentences are functions per language, never English pieces
 *   glued together, because Nepali word order is not English word order:
 *   "109th of 753" is "७५३ मध्ये १०९औँ".
 * - Numbers inside a phrase arrive already formatted for the edition.
 * - `note` is for the reviewer: a choice that could reasonably go another way.
 * - Where a word also appears in the catalog's Nepali names (indicators,
 *   topics, units), the spelling here follows the catalog, so one page does
 *   not spell population two ways.
 */

type Entry = { en: string; ne: string; reviewed: boolean; note?: string };

/* ------------------------------------------------------------------ strings */

export const STRINGS = {
  /* Site chrome */
  "site.name": {
    en: "DataNepal",
    ne: "तथ्याङ्क नेपाल",
    reviewed: false,
    note: "The masthead already prints तथ्याङ्क नेपाल beside DataNepal. Is it the name on the Nepali edition, or a tagline?",
  },
  "site.tagline": {
    en: "Open, documented public data for Nepal. Aggregates only: this platform does not publish personal data.",
    ne: "नेपालका खुला र दस्तावेजीकृत सार्वजनिक तथ्याङ्क। यहाँ समग्र तथ्याङ्क मात्र छ: यो प्लेटफर्मले व्यक्तिगत विवरण प्रकाशित गर्दैन।",
    reviewed: false,
  },
  "site.licence": {
    en: "Code is MIT-licensed. Each dataset carries its own licence and attribution, listed on every page that uses it and in the dataset catalogue.",
    ne: "कोड MIT इजाजतपत्रअन्तर्गत छ। प्रत्येक डेटासेटको आफ्नै इजाजतपत्र र श्रेय छ, जुन त्यसलाई प्रयोग गर्ने हरेक पृष्ठमा र डेटासेट सूचीमा दिइएको छ।",
    reviewed: false,
  },
  "site.skip": {
    en: "Skip to content",
    ne: "मुख्य सामग्रीमा जानुहोस्",
    reviewed: false,
  },
  "nav.main": { en: "Main", ne: "मुख्य", reviewed: false },
  "nav.places": { en: "Places", ne: "स्थानहरू", reviewed: false },
  "nav.indicators": { en: "Indicators", ne: "सूचकहरू", reviewed: false },
  "nav.about": { en: "About", ne: "बारेमा", reviewed: false },
  "nav.compare": { en: "Compare places", ne: "स्थानहरूको तुलना", reviewed: false },
  "nav.datasets": { en: "Dataset catalogue", ne: "डेटासेट सूची", reviewed: false },
  "nav.aboutSite": {
    en: "About DataNepal",
    ne: "तथ्याङ्क नेपालको बारेमा",
    reviewed: false,
    note: "Follows the answer to site.name.",
  },
  "nav.source": { en: "Source code", ne: "स्रोत कोड", reviewed: false },
  "footer.explore": { en: "Explore", ne: "अन्वेषण", reviewed: false },
  "footer.data": { en: "Data", ne: "तथ्याङ्क", reviewed: false },
  "footer.about": { en: "About", ne: "बारेमा", reviewed: false },
  "search.placeholder": { en: "Search…", ne: "खोज्नुहोस्…", reviewed: false },
  "edition.switchTo": {
    en: "नेपाली",
    ne: "English",
    reviewed: false,
    note: "The link to the other edition, written in that edition's language.",
  },

  /* Place hierarchy */
  "type.country": { en: "Country", ne: "देश", reviewed: false },
  "type.province": { en: "Province", ne: "प्रदेश", reviewed: false },
  "type.district": { en: "District", ne: "जिल्ला", reviewed: false },
  "type.local": { en: "Local government", ne: "स्थानीय तह", reviewed: false },
  "type.metropolitan": { en: "Metropolitan city", ne: "महानगरपालिका", reviewed: false },
  "type.sub_metropolitan": {
    en: "Sub-metropolitan city",
    ne: "उपमहानगरपालिका",
    reviewed: false,
  },
  "type.municipality": { en: "Municipality", ne: "नगरपालिका", reviewed: false },
  "type.rural_municipality": {
    en: "Rural municipality",
    ne: "गाउँपालिका",
    reviewed: false,
  },
  "peers.province": {
    en: "provinces",
    ne: "प्रदेश",
    reviewed: false,
    note: "Plural nouns after a number take no हरू in Nepali: ७ प्रदेश, not ७ प्रदेशहरू.",
  },
  "peers.district": { en: "districts", ne: "जिल्ला", reviewed: false },
  "peers.local": { en: "local governments", ne: "स्थानीय तह", reviewed: false },
  "place.nameMissing": {
    en: "No Nepali name is published for this place",
    ne: "यो स्थानको नेपाली नाम प्रकाशित छैन",
    reviewed: false,
    note: "Shown beside the English name where name_ne is null. It is never transliterated.",
  },

  /* Place page navigation */
  "place.crumbs": { en: "Breadcrumb", ne: "पृष्ठको स्थान", reviewed: false },
  "place.switch": { en: "Switch place", ne: "स्थान बदल्नुहोस्", reviewed: false },
  "place.choose": { en: "Choose…", ne: "छान्नुहोस्…", reviewed: false },
  "place.sections": { en: "Sections", ne: "खण्डहरू", reviewed: false },
  "place.compare": {
    en: "Compare with other places",
    ne: "अन्य स्थानसँग तुलना गर्नुहोस्",
    reviewed: false,
  },
  "section.overview": { en: "Overview", ne: "सारांश", reviewed: false },
  "section.population": { en: "Population", ne: "जनसंख्या", reviewed: false },
  "section.education": { en: "Education", ne: "शिक्षा", reviewed: false },
  "section.context": { en: "In context", ne: "तुलनामा", reviewed: false },
  "section.domains": { en: "Every domain", ne: "सबै क्षेत्र", reviewed: false },
  "section.sources": { en: "Sources", ne: "स्रोतहरू", reviewed: false },
  "section.sourcesLong": {
    en: "Sources and coverage",
    ne: "स्रोत र समेटिएको दायरा",
    reviewed: false,
  },

  /* Measures and labels */
  "measure.population": {
    en: "Population",
    ne: "जनसंख्या",
    reviewed: false,
    note: "Spelled as the catalog's indicator and topic names spell it (anusvara: जनसंख्या, सूचकांक), so interface text and data names agree on one page. तथ्याङ्क keeps ङ्क, as NSO's own name does.",
  },
  "measure.households": {
    en: "Households",
    ne: "घरपरिवार",
    reviewed: false,
    note: "The catalog's name for the households indicator. घरधुरी is NSO's census term; whichever is chosen should change in both places.",
  },
  "measure.area": { en: "Area", ne: "क्षेत्रफल", reviewed: false },
  "measure.literacy": { en: "Literacy rate", ne: "साक्षरता दर", reviewed: false },
  "measure.literacyShort": { en: "Literacy", ne: "साक्षरता", reviewed: false },
  "measure.householdSize": {
    en: "People per household",
    ne: "प्रति घरपरिवार जनसंख्या",
    reviewed: false,
  },
  "measure.density": {
    en: "people per km²",
    ne: "जना प्रति वर्ग किमी",
    reviewed: false,
  },
  "label.age": { en: "Age", ne: "उमेर", reviewed: false },
  "label.all": { en: "All", ne: "सबै", reviewed: false },
  "label.type": { en: "Type", ne: "प्रकार", reviewed: false },
  "label.women": { en: "Women", ne: "महिला", reviewed: false },
  "label.men": { en: "Men", ne: "पुरुष", reviewed: false },
  "label.place": { en: "Place", ne: "स्थान", reviewed: false },
  "label.gapPoints": {
    en: "Gap (points)",
    ne: "अन्तर (प्रतिशत बिन्दु)",
    reviewed: false,
  },
  "label.literacyStatus": {
    en: "Literacy status",
    ne: "साक्षरताको अवस्था",
    reviewed: false,
  },
  "label.value": { en: "Value", ne: "मान", reviewed: false },
  "label.source": { en: "Source", ne: "स्रोत", reviewed: false },
  "label.boundary": {
    en: "OCHA administrative boundary",
    ne: "OCHA प्रशासनिक सीमाना",
    reviewed: false,
  },
  "label.ageBands": {
    en: "Five-year age bands.",
    ne: "पाँच वर्षे उमेर समूह।",
    reviewed: false,
  },
  "label.aged5": {
    en: "aged 5 and over",
    ne: "५ वर्ष र सोभन्दा माथिका",
    reviewed: false,
  },

  /* Section titles and links */
  "topic.population": {
    en: "Population & Demographics",
    ne: "जनसंख्या र जनसांख्यिकी",
    reviewed: false,
  },
  "title.ageSex": {
    en: "Age and sex structure",
    ne: "उमेर र लिङ्ग संरचना",
    reviewed: false,
  },
  "title.literacySex": {
    en: "Literacy of women and men",
    ne: "महिला र पुरुषको साक्षरता",
    reviewed: false,
  },
  "title.literacySexProvince": {
    en: "Literacy of women and men, by province",
    ne: "प्रदेशअनुसार महिला र पुरुषको साक्षरता",
    reviewed: false,
  },
  "title.literacyPer100": {
    en: "Literacy, out of every 100 people",
    ne: "प्रत्येक १०० जनामा साक्षरता",
    reviewed: false,
  },
  "title.provincesByPop": {
    en: "Provinces by population",
    ne: "जनसंख्याअनुसार प्रदेश",
    reviewed: false,
  },
  "title.districtsByPop": {
    en: "Districts by population",
    ne: "जनसंख्याअनुसार जिल्ला",
    reviewed: false,
  },
  "title.localGovs": { en: "Local governments", ne: "स्थानीय तहहरू", reviewed: false },
  "link.populationNational": {
    en: "Population nationally",
    ne: "राष्ट्रिय जनसंख्या",
    reviewed: false,
  },
  "link.literacyNational": {
    en: "Literacy nationally",
    ne: "राष्ट्रिय साक्षरता",
    reviewed: false,
  },
  "link.allPlaces": { en: "All places", ne: "सबै स्थान", reviewed: false },
  "link.indicatorIndex": { en: "Indicator index", ne: "सूचक सूची", reviewed: false },
  "link.allIndicators": {
    en: "All indicators and their coverage →",
    ne: "सबै सूचक र तिनको दायरा →",
    reviewed: false,
  },
  "about.literacy": {
    en: "Share of people aged 5 and over who can read and write. The gap is men minus women, in percentage points.",
    ne: "५ वर्ष र सोभन्दा माथिका मध्ये पढ्न र लेख्न सक्नेहरूको अनुपात। अन्तर भनेको पुरुषबाट महिला घटाउँदा आउने प्रतिशत बिन्दु हो।",
    reviewed: false,
  },

  /* Maps and charts */
  "map.measure": {
    en: "Measure shown on the map",
    ne: "नक्सामा देखाइएको मापन",
    reviewed: false,
  },
  "label.noData": { en: "no data", ne: "तथ्याङ्क छैन", reviewed: false },
  "source.nsoCensus": {
    en: "National Statistics Office, 2021 census",
    ne: "राष्ट्रिय तथ्याङ्क कार्यालय, जनगणना २०२१",
    reviewed: false,
    note: "The office's Nepali name as the catalog's organisations table gives it.",
  },
  "map.notAdditive": {
    en: "not additive across places",
    ne: "स्थानहरूमा जोड्न मिल्दैन",
    reviewed: false,
  },

  "chart.chart": { en: "Chart", ne: "चार्ट", reviewed: false },
  "chart.table": { en: "Table", ne: "तालिका", reviewed: false },
  "chart.about": { en: "About this data", ne: "यो तथ्याङ्कको बारेमा", reviewed: false },
  "chart.gapNote": {
    en: "Gap in percentage points, men minus women",
    ne: "अन्तर प्रतिशत बिन्दुमा, पुरुषबाट महिला घटाउँदा",
    reviewed: false,
  },
  "chart.logScale": { en: "log scale", ne: "लघुगणकीय स्केल", reviewed: false },

  "place.nepal": { en: "Nepal", ne: "नेपाल", reviewed: false },
  "org.nso": {
    en: "National Statistics Office",
    ne: "राष्ट्रिय तथ्याङ्क कार्यालय",
    reviewed: false,
    note: "As the catalog's organisations table names it.",
  },
  "org.unfpa": {
    en: "UNFPA",
    ne: "संयुक्त राष्ट्र जनसंख्या कोष",
    reviewed: false,
    note: "The catalog gives UNFPA no Nepali name. Drafted from the agency's common Nepali name; check.",
  },
  "org.ecn": {
    en: "Election Commission Nepal",
    ne: "निर्वाचन आयोग, नेपाल",
    reviewed: false,
  },
  "source.householdNote": {
    en: "Source: National Statistics Office, 2021 census · Census count. People per household is population divided by households.",
    ne: "स्रोत: राष्ट्रिय तथ्याङ्क कार्यालय, जनगणना २०२१ · जनगणनाको गणना। प्रति घरपरिवार जनसंख्या भनेको जनसंख्यालाई घरपरिवार संख्याले भाग गर्दा आउने अङ्क हो।",
    reviewed: false,
  },
  "source.literacyNote": {
    en: "Source: National Statistics Office, 2021 census · Census count. Share of people aged 5 and over who can read and write.",
    ne: "स्रोत: राष्ट्रिय तथ्याङ्क कार्यालय, जनगणना २०२१ · जनगणनाको गणना। ५ वर्ष र सोभन्दा माथिका मध्ये पढ्न र लेख्न सक्नेहरूको अनुपात।",
    reviewed: false,
  },
  "domains.sub": {
    en: "Nepal is the only place with all ten. Below it, five census measures reach province, district and local government.",
    ne: "सबै दस क्षेत्र नेपालका लागि मात्र छन्। त्यसभन्दा तल, जनगणनाका पाँच मापन प्रदेश, जिल्ला र स्थानीय तहसम्म पुग्छन्।",
    reviewed: false,
  },
  "status.election": { en: "Election result", ne: "निर्वाचन परिणाम", reviewed: false },
  "about.elections": {
    en: "There is no national total here: these are seats won by each party, and their sum is the size of the house.",
    ne: "यहाँ राष्ट्रिय जम्मा छैन: यी प्रत्येक दलले जितेका सिट हुन्, र तिनको जोड सदनको आकार हो।",
    reviewed: false,
  },
  "title.electionResults": {
    en: "Election results",
    ne: "निर्वाचन परिणाम",
    reviewed: false,
  },
  "title.resultsByParty": {
    en: "Results by party",
    ne: "दलअनुसार परिणाम",
    reviewed: false,
  },

  /* Status of a figure. Never present a projection as a count. */
  "status.census": { en: "census", ne: "जनगणना", reviewed: false },
  "status.projection": { en: "projection", ne: "प्रक्षेपण", reviewed: false },
  "status.estimate": { en: "estimate", ne: "अनुमान", reviewed: false },
  "status.provisional": { en: "provisional", ne: "अस्थायी", reviewed: false },
  "status.forecast": { en: "forecast", ne: "पूर्वानुमान", reviewed: false },
  "status.withheld": { en: "withheld", ne: "रोकिएको", reviewed: false },
  "status.notCollected": { en: "not collected", ne: "संकलन नगरिएको", reviewed: false },
} satisfies Record<string, Entry>;

export type StringKey = keyof typeof STRINGS;

/* ------------------------------------------------------------------ phrases */

type Phrase<A extends unknown[]> = {
  en: (...a: A) => string;
  ne: (...a: A) => string;
  reviewed: boolean;
  note?: string;
  /** Arguments to render for the reviewer, already formatted per edition. */
  samples: { en: A; ne: A }[];
};
const phrase = <A extends unknown[]>(p: Phrase<A>) => p;

/** "धादिङ" → "धादिङ जिल्ला"; a name that already ends in the word is left alone. */
const suffixed = (name: string, word: string) =>
  name.endsWith(word) ? name : `${name} ${word}`;

export const PHRASES = {
  /** "109th of 753 local governments" */
  rank: phrase<[ordinal: string, of: string, noun: string]>({
    en: (o, of, noun) => `${o} of ${of} ${noun}`,
    ne: (o, of, noun) => `${of} ${noun}मध्ये ${o}`,
    reviewed: false,
    samples: [
      { en: ["109th", "753", "local governments"], ne: ["१०९औँ", "७५३", "स्थानीय तह"] },
      { en: ["1st", "7", "provinces"], ne: ["पहिलो", "७", "प्रदेश"] },
    ],
  }),
  /** "109th of 753", in a tooltip where the noun is already clear. */
  rankShort: phrase<[ordinal: string, of: string]>({
    en: (o, of) => `${o} of ${of}`,
    ne: (o, of) => `${of} मध्ये ${o}`,
    reviewed: false,
    samples: [{ en: ["109th", "753"], ne: ["१०९औँ", "७५३"] }],
  }),
  /** The accessible name of a strip of every peer, with this place on it. */
  stripAria: phrase<
    [
      measure: string,
      place: string,
      value: string,
      ordinal: string,
      of: string,
      noun: string,
      lo: string,
      hi: string,
    ]
  >({
    en: (m, p, v, o, of, noun, lo, hi) =>
      `${m}: ${p} ${v}, ${o} of ${of} ${noun}. Range ${lo} to ${hi}.`,
    ne: (m, p, v, o, of, noun, lo, hi) =>
      `${m}: ${p} ${v}, ${of} ${noun}मध्ये ${o}। दायरा ${lo} देखि ${hi} सम्म।`,
    reviewed: false,
    samples: [
      {
        en: [
          "Literacy rate",
          "Nilkhantha",
          "75.8%",
          "330th",
          "753",
          "local governments",
          "39.2%",
          "91.3%",
        ],
        ne: [
          "साक्षरता दर",
          "नीलकण्ठ",
          "७५.८%",
          "३३०औँ",
          "७५३",
          "स्थानीय तह",
          "३९.२%",
          "९१.३%",
        ],
      },
    ],
  }),
  /** The same, with no place picked out. */
  stripAriaRange: phrase<
    [measure: string, of: string, noun: string, lo: string, hi: string]
  >({
    en: (m, of, noun, lo, hi) => `${m} across ${of} ${noun}, from ${lo} to ${hi}.`,
    ne: (m, of, noun, lo, hi) => `${of} ${noun}को ${m}, ${lo} देखि ${hi} सम्म।`,
    reviewed: false,
    samples: [
      {
        en: ["Literacy rate", "7", "provinces", "69.7%", "82.1%"],
        ne: ["साक्षरता दर", "७", "प्रदेश", "६९.७%", "८२.१%"],
      },
    ],
  }),
  /** Accessible name of a chart's Chart/Table tabs. */
  chartViews: phrase<[title: string]>({
    en: (t) => `${t}: view`,
    ne: (t) => `${t}: हेर्ने तरिका`,
    reviewed: false,
    samples: [{ en: ["Age and sex structure"], ne: ["उमेर र लिङ्ग संरचना"] }],
  }),
  downloadCsv: phrase<[title: string]>({
    en: (t) => `Download ${t} as CSV`,
    ne: (t) => `${t} CSV मा डाउनलोड गर्नुहोस्`,
    reviewed: false,
    samples: [{ en: ["Age and sex structure"], ne: ["उमेर र लिङ्ग संरचना"] }],
  }),
  /** Tooltip heading on the age pyramid: "Age 20-24". */
  ageBand: phrase<[band: string]>({
    en: (b) => `Age ${b}`,
    ne: (b) => `उमेर ${b}`,
    reviewed: false,
    samples: [{ en: ["20-24"], ne: ["२०-२४"] }],
  }),
  /** "8.4% of everyone" */
  shareOfEveryone: phrase<[pct: string]>({
    en: (p) => `${p}% of everyone`,
    ne: (p) => `कुल जनसंख्याको ${p}%`,
    reviewed: false,
    samples: [{ en: ["8.4"], ne: ["८.४"] }],
  }),
  /** "Gap 6.1 points" in the dumbbell's tooltip. */
  gapPoints: phrase<[points: string]>({
    en: (p) => `Gap ${p} points`,
    ne: (p) => `अन्तर ${p} प्रतिशत बिन्दु`,
    reviewed: false,
    samples: [{ en: ["6.1"], ne: ["६.१"] }],
  }),
  /** "12,345 people" */
  people: phrase<[count: string]>({
    en: (n) => `${n} people`,
    ne: (n) => `${n} जना`,
    reviewed: false,
    samples: [{ en: ["12,345"], ne: ["१२,३४५"] }],
  }),
  /** Accessible name of a choropleth: "Map of Nepal's districts by Population". */
  mapAria: phrase<[noun: string, measure: string]>({
    en: (n, m) => `Map of Nepal's ${n} by ${m}`,
    ne: (n, m) => `${m}अनुसार नेपालका ${n}को नक्सा`,
    reviewed: false,
    samples: [{ en: ["districts", "Population"], ne: ["जिल्ला", "जनसंख्या"] }],
  }),
  /** Tooltip on the map: "Ranks 3 of 13 on population". */
  ranksOn: phrase<[rank: string, of: string, measure: string]>({
    en: (r, of, m) => `Ranks ${r} of ${of} on ${m}`,
    ne: (r, of, m) => `${m}मा ${of} मध्ये ${r} औँ`,
    reviewed: false,
    samples: [{ en: ["3", "13", "population"], ne: ["३", "१३", "जनसंख्या"] }],
  }),
  /** "Districts ranked by literacy rate" */
  rankedBy: phrase<[noun: string, measure: string]>({
    en: (n, m) => `${n} ranked by ${m}`,
    ne: (n, m) => `${m}अनुसार ${n}को क्रम`,
    reviewed: false,
    samples: [{ en: ["Districts", "literacy rate"], ne: ["जिल्ला", "साक्षरता दर"] }],
  }),
  otherParties: phrase<[count: string]>({
    en: (n) => `${n} other parties`,
    ne: (n) => `अन्य ${n} दल`,
    reviewed: false,
    samples: [{ en: ["52"], ne: ["५२"] }],
  }),
  /** "125 seats"; the raw count picks the English plural. */
  seats: phrase<[count: string, raw: number]>({
    en: (n, raw) => `${n} ${raw === 1 ? "seat" : "seats"}`,
    ne: (n) => `${n} सिट`,
    reviewed: false,
    samples: [
      { en: ["125", 125], ne: ["१२५", 125] },
      { en: ["1", 1], ne: ["१", 1] },
    ],
  }),
  /** The disclosure over a data table: "View all 13 local governments". */
  viewAll: phrase<[count: string, noun: string]>({
    en: (n, noun) => `View all ${n} ${noun}`,
    ne: (n, noun) => `सबै ${n} ${noun} हेर्नुहोस्`,
    reviewed: false,
    samples: [{ en: ["13", "local governments"], ne: ["१३", "स्थानीय तह"] }],
  }),
  nepalLede: phrase<[provinces: string, districts: string, locals: string]>({
    en: (p, d, l) =>
      `A federal democratic republic of ${p} provinces, ${d} districts and ${l} local governments.`,
    ne: (p, d, l) =>
      `${p} प्रदेश, ${d} जिल्ला र ${l} स्थानीय तह भएको संघीय लोकतान्त्रिक गणतन्त्र।`,
    reviewed: false,
    samples: [{ en: ["7", "77", "753"], ne: ["७", "७७", "७५३"] }],
  }),
  provinceLede: phrase<[districts: string]>({
    en: (d) => `One of Nepal’s seven provinces, made up of ${d} districts.`,
    ne: (d) => `नेपालका सात प्रदेशमध्ये एक, ${d} जिल्ला मिलेर बनेको।`,
    reviewed: false,
    samples: [{ en: ["13"], ne: ["१३"] }],
  }),
  /** The province arrives as its full Nepali name, "बागमती प्रदेश". */
  districtLede: phrase<[province: string, locals: string]>({
    en: (p, l) => `A district of ${p} Province, made up of ${l} local governments.`,
    ne: (p, l) => `${p}को एक जिल्ला, ${l} स्थानीय तह मिलेर बनेको।`,
    reviewed: false,
    samples: [{ en: ["Bagmati", "13"], ne: ["बागमती प्रदेश", "१३"] }],
  }),
  locatorAria: phrase<[where: string, place: string]>({
    en: (w, p) => `Map of ${w} with ${p} highlighted`,
    ne: (w, p) => `${p} देखाइएको ${w}को नक्सा`,
    reviewed: false,
    samples: [
      { en: ["Dhading", "Nilkhantha"], ne: ["धादिङ जिल्ला", "नीलकण्ठ नगरपालिका"] },
    ],
  }),
  /** "in the 2023 projection" under a census population. */
  laterEstimate: phrase<[value: string, year: string]>({
    en: (v, y) => `${v} in the ${y} projection`,
    ne: (v, y) => `${y} को प्रक्षेपणमा ${v}`,
    reviewed: false,
    samples: [{ en: ["2,180,000", "2023"], ne: ["२१,८०,०००", "२०२३"] }],
  }),
  perHousehold: phrase<[size: string]>({
    en: (s) => `${s} people per household`,
    ne: (s) => `प्रति घरपरिवार ${s} जना`,
    reviewed: false,
    samples: [{ en: ["3.59"], ne: ["३.५९"] }],
  }),
  areaKm: phrase<[area: string]>({
    en: (a) => `${a} km²`,
    ne: (a) => `${a} वर्ग किमी`,
    reviewed: false,
    samples: [{ en: ["200"], ne: ["२००"] }],
  }),
  whenAged5: phrase<[year: string]>({
    en: (y) => `${y} census, aged 5 and over`,
    ne: (y) => `जनगणना ${y}, ५ वर्ष र सोभन्दा माथिका`,
    reviewed: false,
    samples: [{ en: ["2021"], ne: ["२०२१"] }],
  }),
  under15: phrase<[n: string]>({
    en: (n) => `${n} in every 100 people are under 15.`,
    ne: (n) => `प्रत्येक १०० जनामध्ये ${n} जना १५ वर्षमुनिका छन्।`,
    reviewed: false,
    samples: [{ en: ["28"], ne: ["२८"] }],
  }),
  ageAboutProjection: phrase<[bandYear: string, censusYear: string]>({
    en: (b, c) =>
      `Five-year bands from UNFPA's ${b} projection, a different reference period from the ${c} census count above. UNFPA publishes age detail down to district level and no further.`,
    ne: (b, c) =>
      `संयुक्त राष्ट्र जनसंख्या कोषको ${b} को प्रक्षेपणबाट लिइएका पाँच वर्षे समूह, माथिको ${c} को जनगणनाभन्दा फरक सन्दर्भ अवधि। यो कोषले उमेरको विवरण जिल्ला तहसम्म मात्र प्रकाशित गर्छ।`,
    reviewed: false,
    samples: [{ en: ["2023", "2021"], ne: ["२०२३", "२०२१"] }],
  }),
  ageTableCaption: phrase<[place: string, year: string]>({
    en: (p, y) => `${p} population by age and sex, ${y}`,
    ne: (p, y) => `${p}को उमेर र लिङ्गअनुसार जनसंख्या, ${y}`,
    reviewed: false,
    samples: [{ en: ["Dhading", "2023"], ne: ["धादिङ जिल्ला", "२०२३"] }],
  }),
  pyramidCaption: phrase<[place: string, year: string]>({
    en: (p, y) => `${p} population by five-year age group and sex, ${y}`,
    ne: (p, y) => `${p}को पाँच वर्षे उमेर समूह र लिङ्गअनुसार जनसंख्या, ${y}`,
    reviewed: false,
    samples: [{ en: ["Dhading", "2023"], ne: ["धादिङ जिल्ला", "२०२३"] }],
  }),
  /** The gap finding; the Nepal comparison is dropped on Nepal's own page. */
  sexGap: phrase<[points: string, place: string, nepalPoints: string | null]>({
    en: (g, p, n) =>
      `${g} points between men and women in ${p}${n ? `, against ${n} for Nepal` : ""}.`,
    ne: (g, p, n) =>
      `${p}मा पुरुष र महिलाबीच ${g} प्रतिशत बिन्दुको अन्तर${n ? `, नेपालमा ${n}` : ""}।`,
    reviewed: false,
    samples: [
      { en: ["14.2", "Nilkhantha", "14.9"], ne: ["१४.२", "नीलकण्ठ नगरपालिका", "१४.९"] },
      { en: ["14.9", "Nepal", null], ne: ["१४.९", "नेपाल", null] },
    ],
  }),
  sexTableCaption: phrase<[place: string]>({
    en: (p) => `Literacy of women and men, ${p}`,
    ne: (p) => `महिला र पुरुषको साक्षरता, ${p}`,
    reviewed: false,
    samples: [{ en: ["Nilkhantha"], ne: ["नीलकण्ठ नगरपालिका"] }],
  }),
  dumbbellCaption: phrase<[place: string, year: string]>({
    en: (p, y) => `Literacy rate of women and men, ${p}, ${y} census`,
    ne: (p, y) => `महिला र पुरुषको साक्षरता दर, ${p}, जनगणना ${y}`,
    reviewed: false,
    samples: [{ en: ["Nilkhantha", "2021"], ne: ["नीलकण्ठ नगरपालिका", "२०२१"] }],
  }),
  canReadWrite: phrase<[n: string]>({
    en: (n) => `${n} in every 100 people aged 5 and over can read and write.`,
    ne: (n) =>
      `५ वर्ष र सोभन्दा माथिका प्रत्येक १०० जनामध्ये ${n} जना पढ्न र लेख्न सक्छन्।`,
    reviewed: false,
    samples: [{ en: ["76"], ne: ["७६"] }],
  }),
  statusTableCaption: phrase<[place: string]>({
    en: (p) => `Population aged 5 and over by literacy status and sex, ${p}`,
    ne: (p) => `साक्षरताको अवस्था र लिङ्गअनुसार ५ वर्ष र सोभन्दा माथिको जनसंख्या, ${p}`,
    reviewed: false,
    samples: [{ en: ["Nilkhantha"], ne: ["नीलकण्ठ नगरपालिका"] }],
  }),
  waffleCaption: phrase<[place: string, year: string]>({
    en: (p, y) =>
      `Literacy status of people aged 5 and over in ${p}, out of 100, ${y} census`,
    ne: (p, y) =>
      `${p}मा ५ वर्ष र सोभन्दा माथिकाको साक्षरताको अवस्था, प्रति १००, जनगणना ${y}`,
    reviewed: false,
    samples: [{ en: ["Nilkhantha", "2021"], ne: ["नीलकण्ठ नगरपालिका", "२०२१"] }],
  }),
  childrenSub: phrase<[count: string, noun: string]>({
    en: (n, noun) => `${n} ${noun}. By population, 2021 census.`,
    ne: (n, noun) => `${n} ${noun}। जनसंख्याअनुसार, जनगणना २०२१।`,
    reviewed: false,
    samples: [{ en: ["13", "local governments"], ne: ["१३", "स्थानीय तह"] }],
  }),
  siblingsSub: phrase<[place: string, count: string, parent: string]>({
    en: (p, n, parent) =>
      `Where ${p} sits among the ${n} local governments of ${parent}. By population, 2021 census.`,
    ne: (p, n, parent) =>
      `${parent}का ${n} स्थानीय तहमध्ये ${p} कहाँ छ। जनसंख्याअनुसार, जनगणना २०२१।`,
    reviewed: false,
    samples: [
      {
        en: ["Nilkhantha", "13", "Dhading"],
        ne: ["नीलकण्ठ नगरपालिका", "१३", "धादिङ जिल्ला"],
      },
    ],
  }),
  gridCaption: phrase<[place: string, noun: string]>({
    en: (p, noun) => `${p} by ${noun}, census`,
    ne: (p, noun) => `${p}, ${noun}अनुसार, जनगणना`,
    reviewed: false,
    samples: [
      { en: ["Dhading", "local governments"], ne: ["धादिङ जिल्ला", "स्थानीय तह"] },
    ],
  }),
  electionsTitle: phrase<[dimension: string, year: string]>({
    en: (d, y) => `Elections: ${d.toLowerCase()} results, ${y}`,
    ne: (d, y) => `निर्वाचन: ${d}अनुसार परिणाम, ${y}`,
    reviewed: false,
    samples: [{ en: ["Political party", "2022"], ne: ["राजनीतिक दल", "२०२२"] }],
  }),
  wonOf: phrase<[party: string, won: string, of: string]>({
    en: (p, w, of) => `${p} won ${w} of ${of}.`,
    ne: (p, w, of) => `${of} मध्ये ${p}ले ${w} जिते।`,
    reviewed: false,
    samples: [
      { en: ["Nepali Congress", "57", "165"], ne: ["नेपाली कांग्रेस", "५७", "१६५"] },
    ],
  }),
  coverageNepal: phrase<[sub: string, all: string]>({
    en: (s, a) =>
      `${s} of ${a} measures are published below the national level, all from the 2021 census.`,
    ne: (s, a) =>
      `${a} मापनमध्ये ${s} मात्र राष्ट्रिय तहभन्दा तल प्रकाशित छन्, सबै जनगणना २०२१ बाट।`,
    reviewed: false,
    samples: [{ en: ["5", "36"], ne: ["५", "३६"] }],
  }),
  coverageLocal: phrase<[names: string]>({
    en: (n) =>
      `Measures such as ${n} are published for Nepal as a whole and are not broken down to this level by their source, so they have no section here.`,
    ne: (n) =>
      `${n} जस्ता मापन सम्पूर्ण नेपालका लागि मात्र प्रकाशित छन् र तिनका स्रोतले यो तहसम्म छुट्याउँदैनन्, त्यसैले यहाँ तिनको खण्ड छैन।`,
    reviewed: false,
    samples: [
      {
        en: ["agricultural land, forest area and unemployment rate"],
        ne: ["कृषि भूमि, वन क्षेत्र र बेरोजगारी दर"],
      },
    ],
  }),
  /** The meta description of a place page. */
  placeMeta: phrase<[place: string, population: string, year: string]>({
    en: (p, n, y) => `${p}: population ${n} at the ${y} census.`,
    ne: (p, n, y) => `${p}: जनगणना ${y} अनुसार जनसंख्या ${n}।`,
    reviewed: false,
    samples: [
      {
        en: ["Nilkhantha", "58,828", "2021"],
        ne: ["नीलकण्ठ नगरपालिका", "५८,८२८", "२०२१"],
      },
    ],
  }),
  /** "1st of 13 in Dhading" */
  rankWithin: phrase<[ordinal: string, of: string, parent: string]>({
    en: (o, of, parent) => `${o} of ${of} in ${parent}`,
    ne: (o, of, parent) => `${parent}का ${of} मध्ये ${o}`,
    reviewed: false,
    samples: [{ en: ["1st", "13", "Dhading"], ne: ["पहिलो", "१३", "धादिङ"] }],
  }),
  /** "2021 census" / "2023 projection" */
  when: phrase<[year: string, status: string]>({
    en: (y, s) => `${y} ${s}`,
    ne: (y, s) => `${s} ${y}`,
    reviewed: false,
    note: "NSO itself calls this census राष्ट्रिय जनगणना २०७८. ADR-0012 keeps Gregorian years on both editions and allows Bikram Sambat only where the source states it, which NSO does. Should the census be named by its BS year?",
    samples: [
      { en: ["2021", "census"], ne: ["२०२१", "जनगणना"] },
      { en: ["2023", "projection"], ne: ["२०२३", "प्रक्षेपण"] },
    ],
  }),
  /**
   * "A municipality in Dhading District, Bagmati Province, one of 13 local
   * governments there."
   *
   * The Nepali names arrive whole, "धादिङ जिल्ला" and "बागमती प्रदेश", as in
   * districtLede. This template used to add the word again, and every local
   * page read "बागमती प्रदेश प्रदेश, धादिङ जिल्ला जिल्लाको". Two districts'
   * source names carry no जिल्ला -- the Nawalparasi pair, named by their
   * Bardaghat Susta halves -- so the word is added only where it is missing.
   */
  localLede: phrase<[type: string, district: string, province: string, count: string]>({
    en: (t, d, p, n) =>
      `A ${t.toLowerCase()} in ${d} District, ${p} Province, one of ${n} local governments there.`,
    ne: (t, d, p, n) =>
      `${suffixed(p, "प्रदेश")}, ${suffixed(d, "जिल्ला")}को ${t}, जिल्लाका ${n} स्थानीय तहमध्ये एक।`,
    reviewed: false,
    samples: [
      {
        en: ["Municipality", "Dhading", "Bagmati", "13"],
        ne: ["नगरपालिका", "धादिङ जिल्ला", "बागमती प्रदेश", "१३"],
      },
      {
        en: ["Rural municipality", "Nawalparasi East", "Gandaki", "8"],
        ne: ["गाउँपालिका", "नवलपरासी (बर्दघाट सुस्ता पूर्व)", "गण्डकी प्रदेश", "८"],
      },
    ],
  }),
  /** "Matches the national figure" / "3.6 points above the national figure" */
  gapNational: phrase<[points: string, direction: "above" | "below" | "same"]>({
    en: (p, d) =>
      d === "same"
        ? "Matches the national figure"
        : `${p} points ${d === "above" ? "above" : "below"} the national figure`,
    ne: (p, d) =>
      d === "same"
        ? "राष्ट्रिय दरसँग बराबर"
        : `राष्ट्रिय दरभन्दा ${p} प्रतिशत बिन्दु ${d === "above" ? "माथि" : "तल"}`,
    reviewed: false,
    samples: [
      { en: ["", "same"], ne: ["", "same"] },
      { en: ["3.6", "above"], ne: ["३.६", "above"] },
      { en: ["0.4", "below"], ne: ["०.४", "below"] },
    ],
  }),
  /** "18.1% of Dhading" */
  shareOf: phrase<[share: string, parent: string]>({
    en: (s, p) => `${s} of ${p}`,
    ne: (s, p) => `${p}को ${s}`,
    reviewed: false,
    samples: [{ en: ["18.1%", "Dhading"], ne: ["१८.१%", "धादिङ"] }],
  }),
  /** The hint under a strip of every peer. */
  stripHint: phrase<[count: string, noun: string]>({
    en: (n, noun) =>
      `Each dot is one of Nepal's ${n} ${noun}. Hover or tap a dot to see which.`,
    ne: (n, noun) =>
      `प्रत्येक थोप्लो नेपालका ${n} ${noun}मध्ये एक हो। कुन हो भनेर हेर्न थोप्लोमा कर्सर राख्नुहोस् वा छुनुहोस्।`,
    reviewed: false,
    samples: [{ en: ["753", "local governments"], ne: ["७५३", "स्थानीय तह"] }],
  }),
  /** "A district of Bagmati Province" style eyebrow. */
  placeEyebrow: phrase<[type: string, parent: string, parentType: string]>({
    en: (t, p, pt) => `${t} · ${p} ${pt}`,
    ne: (t, p, pt) => `${t} · ${p} ${pt}`,
    reviewed: false,
    samples: [
      {
        en: ["Municipality", "Dhading", "District"],
        ne: ["नगरपालिका", "धादिङ", "जिल्ला"],
      },
    ],
  }),
} as const;

export type PhraseKey = keyof typeof PHRASES;
