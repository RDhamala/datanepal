import places from "../generated/home.json";
import { census, censusStory } from "./place-stories";

/*
  Which census measures the site also shows for 2011.

  The 2011 figures reach the pages through the homepage's own file, not
  through observations(), so coverageByIndicator() sees one period and the
  Indicators page said "2021 only" of six measures whose 2011 figures are
  drawn on every place page. Read from the stories that draw them, so the label
  follows the charts instead of a list kept here.
*/
const nepal = places.find((p) => p.level === 0)!;

const years = new Map<string, number[]>();
census.forEach(([id], i) => {
  const found = censusStory(nepal, i).points.map((p) => p.year);
  // Women's and men's literacy share an id with the count of literate people,
  // and only the count has a 2011 figure.
  if (found.length > 1) years.set(id, found);
});

/** The census years shown for a measure, or null where there is only 2021. */
export const censusYears = (indicatorId: string): number[] | null =>
  years.get(indicatorId) ?? null;
