import type { Metadata } from "next";
import {
  numericAt,
  observations,
  pickMember,
  populationOf,
  type Place,
  type Topic,
} from "./data";
import { TYPE_NAME } from "./editorial";
import { formatNumber } from "./format";
import { placePreview } from "./share";
import { metaDescription, SITE_ORIGIN, siteUrl } from "./site";

/*
  What a search result says about a page: its title and the line beneath.

  None of this is drawn on the page. The headings are short because the page
  around them says "Nepal"; a search result has no page around it, and
  "Literacy rate — DataNepal" is one of two hundred literacy rates.
*/

/**
 * "Literacy rate, Nepal". A comma rather than "in Nepal", because it reads
 * correctly after every name in the catalogue, including "Current account
 * balance, share of GDP". A name that already says Nepal is left alone.
 */
export const nepalTitle = (name: string) =>
  /\bNepal\b/.test(name) ? name : `${name}, Nepal`;

/**
 * Title, description and link preview for one place.
 *
 * `within` is its parents, nearest first. A local government is titled with
 * its district because 22 names recur across districts, and every place with
 * its country because Lalitpur and Bharatpur are also cities in India. The
 * Nepali name is in the description because people search by it, and only the
 * nearest parent, so that the figures fit before a search result cuts the line.
 */
export async function placeMetadata(
  place: Place,
  within: Place[],
  href: string,
): Promise<Metadata> {
  const type = TYPE_NAME[place.place_type] ?? "Local government";
  const name = `${place.name_en} ${type}`;
  const local = within.length === 2;
  const title = [name, ...(local ? [within[0].name_en] : []), "Nepal"].join(", ");
  const where = [
    place.name_ne ? `${name} (${place.name_ne})` : name,
    ...within.slice(0, 1).map((p) => `${p.name_en} ${TYPE_NAME[p.place_type]}`),
    "Nepal",
  ].join(", ");

  const pop = await populationOf(place);
  const literacy = pickMember(
    numericAt(await observations(), place.place_id, "literacy_rate").filter(
      (r) =>
        r.status === "actual" && Number(r.period_start.slice(0, 4)) === pop?.period,
    ),
    "sex",
    "all",
  )?.value_numeric;
  const figures = pop && [
    `population ${formatNumber(pop.total)}`,
    ...(typeof literacy === "number" ? [`literacy ${literacy.toFixed(1)}%`] : []),
  ];
  return {
    title,
    openGraph: placePreview(href, title),
    description: metaDescription(
      figures
        ? `${where}: ${figures.join(", ")} (${pop.period} ${pop.status === "actual" ? "census" : "projection"}).`
        : `${where}.`,
    ),
  };
}

/*
  The catalogue's topic descriptions are a few words written to sit under a
  heading. These name what each page actually holds, in the words people
  search with. A topic missing here falls back to the catalogue's line.
*/
const TOPIC_DESCRIPTIONS: Partial<Record<string, string>> = {
  population:
    "Nepal's population by age, sex, religion, mother tongue and caste or ethnicity from the 2021 census, with official projections to 2051.",
  economy:
    "Nepal's GDP, inflation, remittances, foreign exchange reserves, exports, imports, poverty and food prices, from official sources.",
  government:
    "Nepal's government revenue, tax and debt, federal grants to local governments, and what provinces and local governments spent.",
  elections:
    "Nepal's House of Representatives election results: seats won, votes received and elected members, by party and constituency.",
  education:
    "Literacy, school attendance and education levels in Nepal, with the number of schools, students and teachers.",
  health:
    "Life expectancy, maternal and child mortality, immunization, disability and registered health facilities in Nepal.",
  agriculture:
    "Farms, farm land, cereal yield and food production in Nepal, and agriculture's share of the economy.",
  infrastructure:
    "Electricity, drinking water, toilets, cooking fuel, housing, internet and mobile phones in Nepal.",
  environment:
    "Rainfall, forest area, air pollution, protected areas, carbon emissions and deaths in disasters in Nepal.",
  tourism:
    "Tourist arrivals in Nepal, how long visitors stay, what tourism earns, and foreign visitors to national parks.",
  labour:
    "Jobs, occupations, unemployment and labour force participation in Nepal, and people living abroad or moving within the country.",
};

export const topicDescription = (
  topic: Pick<Topic, "topic_id" | "name_en" | "description">,
) =>
  TOPIC_DESCRIPTIONS[topic.topic_id] ??
  topic.description ??
  `${topic.name_en} indicators for Nepal.`;

/**
 * The site's name, for the line above its search results. Google reads it from
 * the homepage only, and it names the site, never a person or organisation
 * behind it.
 */
export const websiteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "DataNepal",
  alternateName: ["Data Nepal", new URL(SITE_ORIGIN).hostname],
  url: siteUrl("/"),
};
