import type places from "../generated/home.json";
import sources from "../generated/home-sources.json";

export type Place = (typeof places)[number];
export type Point = {
  label?: string;
  status?: string;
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
  source: string;
  url: string;
  text: string;
  points: Point[];
};

// A note says what the title and period do not. A plain count needs none.
export const census = [
  [
    "literacy_rate",
    "Literacy rate",
    "Education",
    "People aged five and over who can read and write.",
  ],
  ["households", "Households", "Population", ""],
  [
    "absent_population_abroad",
    "Living abroad",
    "Migration",
    "People reported by their households as living abroad on census night.",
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
    "People aged five and over who can read and write.",
  ],
  ["population", "Population", "Population", ""],
  [
    "literate_population",
    "Women’s literacy",
    "Education",
    "Literacy among women and girls aged five and over.",
  ],
  [
    "literate_population",
    "Men’s literacy",
    "Education",
    "Literacy among men and boys aged five and over.",
  ],
  [
    "households_by_drinking_water",
    "Piped water",
    "Housing",
    "Households with piped water on their premises.",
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
    "Households using firewood as their main cooking fuel.",
  ],
  [
    "population_by_disability",
    "Reported disability",
    "Health",
    "Share of the population reporting a disability.",
  ],
  [
    "population_by_economic_activity",
    "Employment",
    "Labour",
    "People usually active and employed as a share of everyone aged ten and over.",
  ],
  [
    "absent_population_by_reason",
    "Abroad for paid work",
    "Migration",
    "People away for a wage or salary as a share of all people reported abroad.",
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
    "Funds allocated to local governments. Allocations can differ from actual spending.",
  ],
  [
    "local_government_expenditure",
    "Local government spending",
    "Budget",
    "Total expenditure across all funding sources.",
  ],
  [
    "gdp_current_npr",
    "GDP (current NPR)",
    "Economy",
    "Output at current prices, in Nepalese rupees.",
  ],
  [
    "cpi_inflation_fiscal_year",
    "Inflation",
    "Economy",
    "Annual change in consumer prices, measured over Nepal’s fiscal year.",
  ],
];
export function fiscalStories(p: Place): Story[] {
  return fiscalItems.flatMap(([id, title, topic, description]) => {
    const points = p.finance
      .filter((row) => row.id === id)
      .map((row) => {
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
          id === "cpi_inflation_fiscal_year"
            ? value.toFixed(2) + "%"
            : "NPR " +
              new Intl.NumberFormat("en-US", {
                notation: "compact",
                maximumFractionDigits: 2,
              }).format(value);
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
        note: description + " Fiscal years run from mid-July to mid-July.",
        period: latest.label,
        status: latest.status,
        source,
        url,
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
    note: "People in households that consume less than Rs 72,908 per person a year, the national poverty line.",
    period: "2022/23 · likely range " + rangeText(rate),
    status: p.level < 2 ? "Survey estimate" : "Modelled estimate",
    source,
    url,
    text: rate.value.toFixed(1) + "%",
    points: [],
  };
}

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
    note: (
      note +
      (p.level === 3 && [1, 3, 4, 5].includes(i)
        ? " Local counts exclude institutions."
        : "")
    ).trim(),
    source: "National Statistics Office",
    url: "https://censusresults.nsonepal.gov.np/",
  };
}
