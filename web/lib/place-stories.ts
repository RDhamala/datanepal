import type places from "../generated/home.json";
import sources from "../generated/home-sources.json";
import { rupees } from "./rupees";

export type Place = (typeof places)[number];
/** The order the district map lays its names out in, on the page and at build. */
export const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "en");
export type Point = {
  label?: string;
  /** The axis label, where the label is too long for it ("FY 2082/83"). */
  tick?: string;
  status?: string;
  /** Position on the time axis: a year, or a month counted from year 0. */
  year: number;
  value: number;
  text: string;
};
export type Story = {
  id: string;
  title: string;
  topic: string;
  note: string;
  period: string;
  status: string;
  /** Who a count leaves out, printed beside its year. */
  basis?: string;
  source: string;
  url: string;
  /** The source's entry on the Sources page, /datasets/#<dataset>. */
  dataset: string;
  text: string;
  points: Point[];
  /** Where the "Explore ..." button goes, when not to the story's own indicator. */
  href?: string;
  /** A second figure printed beneath the first, such as the year's average. */
  secondary?: string;
};

/** A newer figure from another series, which a story can lead with. */
export type Latest = {
  indicatorId: string;
  text: string;
  /** "Mid-Nov 2026 · year on year". */
  period: string;
  status: string;
  source: string;
  url: string;
  /** The source's entry on the Sources page, /datasets/#<dataset>. */
  dataset: string;
};

/**
 * Inflation leads with the latest month on a year earlier, because that is
 * what "inflation now" means. The fiscal year's average moves to the line
 * beneath it, and its history stays the chart.
 */
export function leadWith(s: Story, latest: Latest): Story {
  return {
    ...s,
    text: latest.text,
    period: latest.period,
    status: latest.status,
    source: latest.source,
    url: latest.url,
    dataset: latest.dataset,
    href: "/indicators/" + latest.indicatorId.replaceAll("_", "-") + "/",
    note: "The chart shows each fiscal year's average.",
    secondary: s.period.replace(/^FY .*\((.*)\)$/, "FY $1") + " average " + s.text,
  };
}

// A note says what the title and period do not. A plain count needs none.
export const census = [
  [
    "literacy_rate",
    "Literacy rate",
    "Education",
    "People aged 5+ who can read and write.",
  ],
  ["households", "Households", "Population", ""],
  [
    "absent_population_abroad",
    "Living abroad",
    "Migration",
    "Reported by their households in Nepal.",
  ],
  [
    "population_5plus",
    "Population aged 5+",
    "Population",
    "People aged five and over.",
  ],
  [
    "literate_population",
    "Literate population",
    "Education",
    "People aged 5+ who can read and write.",
  ],
  ["population", "Population", "Population", ""],
  [
    "literate_population",
    "Women’s literacy",
    "Education",
    "Share of women and girls aged 5+.",
  ],
  [
    "literate_population",
    "Men’s literacy",
    "Education",
    "Share of men and boys aged 5+.",
  ],
  [
    "households_by_drinking_water",
    "Piped water",
    "Housing",
    "Households with piped water at home.",
  ],
  [
    "households_by_facility",
    "Internet at home",
    "Housing",
    "Households with internet access.",
  ],
  [
    "households_by_lighting",
    "Electric lighting",
    "Housing",
    "Households using electricity for lighting.",
  ],
  ["households_by_toilet", "Toilet access", "Housing", "Households with a toilet."],
  [
    "households_by_cooking_fuel",
    "Firewood for cooking",
    "Housing",
    "Households that cook mainly with firewood.",
  ],
  [
    "population_by_disability",
    "Reported disability",
    "Health",
    "People who reported a disability.",
  ],
  [
    "population_by_economic_activity",
    "Employment",
    "Labour",
    "People aged 10+ who are usually employed.",
  ],
  [
    "absent_population_by_reason",
    "Abroad for paid work",
    "Migration",
    "People abroad who left for a wage or salary.",
  ],
];

export const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
export const percent = (i: number) => i === 0 || i > 5;
export const display = (v: number, i: number) =>
  percent(i) ? v.toFixed(1) + "%" : number.format(v);

const fiscalItems = [
  [
    "federal_transfers_to_local_governments",
    "Federal grants",
    "Budget",
    "Money set aside, not money spent.",
  ],
  [
    "local_government_expenditure",
    "Local government spending",
    "Budget",
    "Spent by local governments, from any source.",
  ],
  [
    "gdp_current_npr",
    "GDP (current NPR)",
    "Economy",
    "Goods and services, at current prices.",
  ],
  [
    "cpi_inflation_fiscal_year",
    "Inflation",
    "Economy",
    "Annual change in consumer prices.",
  ],
];
/** One budget or economy series by year. The last years may be provisional. */
export const fiscalPoints = (p: Place, id: string) =>
  p.finance
    .filter((row) => row.id === id)
    .flatMap(({ from, settled, status, dataset, values }) =>
      values.map((value, i) => ({
        year: from + i,
        value,
        status: i < settled ? status : "provisional",
        dataset,
      })),
    );

export function fiscalStories(p: Place): Story[] {
  return fiscalItems.flatMap(([id, title, topic, description]) => {
    const points = fiscalPoints(p, id).map((row) => {
      const { year, value, status, dataset } = row;
      const label =
        "FY " +
        (year + 57) +
        "/" +
        String(year + 58).slice(-2) +
        " (" +
        year +
        "/" +
        String(year + 1).slice(-2) +
        ")";
      const text =
        id === "cpi_inflation_fiscal_year" ? value.toFixed(2) + "%" : rupees(value);
      return { year, value, text, label, status, dataset };
    });
    const latest = points.at(-1);
    if (!latest) return [];
    const [source, url] = (sources as Record<string, string[]>)[latest.dataset] ?? [
      "Source details",
      "/datasets/",
    ];
    return [
      {
        id,
        title,
        topic,
        note: description,
        period: latest.label,
        status: latest.status,
        source,
        url,
        dataset: latest.dataset,
        points,
        text: latest.text,
      },
    ];
  });
}

export type Range = { value: number; low: number; high: number };
export const povertyOf = (p: Place): Range => {
  const [value, low, high] = p.poverty;
  return { value, low, high };
};
export const rangeText = (r: Range) =>
  Math.round(r.low) + "% to " + Math.round(r.high) + "%";

/** The likely range is part of the period line, so no view or citation drops it. */
export function povertyStory(p: Place): Story {
  const rate = povertyOf(p);
  const [source, url] = (sources as Record<string, string[]>)["nso-poverty-2023"];
  return {
    id: "poverty_rate",
    title: "Poverty rate",
    topic: "Economy",
    note: "People consuming under Rs 72,908 a year.",
    period: "2022/23 · likely range " + rangeText(rate),
    status: p.level < 2 ? "Survey estimate" : "Modelled estimate",
    source,
    url,
    dataset: "nso-poverty-2023",
    text: rate.value.toFixed(1) + "%",
    points: [],
  };
}

/** Local counts leave out hostels, barracks, prisons and hospitals. */
const householdsOnly = "Excludes institutions";

export function censusStory(p: Place, i: number): Story {
  const [id, title, topic, note] = census[i];
  const text = display(p.values[i], i);
  const points = [{ year: 2021, value: p.values[i], text }];
  if (i < p.prior.length)
    points.unshift({ year: 2011, value: p.prior[i], text: display(p.prior[i], i) });
  return {
    id,
    title,
    topic,
    text,
    points,
    period: "2021 Census",
    status: percent(i) ? "Rate" : "Count",
    basis: p.level === 3 && [1, 3, 4, 5].includes(i) ? householdsOnly : undefined,
    note,
    source: "National Statistics Office",
    url: "https://censusresults.nsonepal.gov.np/",
    dataset: "nso-nphc-2021",
  };
}
