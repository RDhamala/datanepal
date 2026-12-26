import {
  country,
  distributionsFor,
  indicators,
  producerOf,
  topics,
  units,
} from "@/lib/data";
import { nationalFigures } from "@/lib/editorial";
import { exactValue } from "@/lib/findings";
import { introductionOf } from "@/lib/introductions";
import { monthlySeriesFor } from "@/lib/nrb-months";
import type { Latest } from "@/lib/place-stories";
import { cache } from "react";

/**
 * The map's own topic names, where the catalogue's are longer. The census and
 * budget figures already use these, so each topic is listed once.
 */
const short: Record<string, string> = {
  environment: "Environment",
  government: "Budget",
  labour: "Labour",
};

export const readerData = cache(async () => {
  const [np, catalogue, groups] = await Promise.all([
    country(),
    indicators(),
    topics(),
  ]);
  if (!np) throw new Error("Missing country");
  const [distributions, figures, inflation] = await Promise.all([
    distributionsFor(np.place_id),
    nationalFigures(
      catalogue
        .filter((i) => i.dataset_id === "worldbank-npl")
        .map((i) => i.indicator_id),
    ),
    latestInflation(),
  ]);
  const seats = distributions.find((d) => d.indicatorId === "hor_fptp_seats_won");
  if (!seats) throw new Error("Incomplete home release");
  const series = figures.map((f) => {
    const indicator = catalogue.find((i) => i.indicator_id === f.indicatorId);
    const topic = groups.find((t) => t.topic_id === indicator?.topic_id);
    return {
      id: f.indicatorId,
      title: f.label,
      topic: (topic && (short[topic.topic_id] ?? topic.name_en)) ?? "Economy",
      note: (indicator && introductionOf(indicator)) ?? "",
      period: f.period,
      status: f.status ?? "Reported",
      source: f.source?.publisher ?? "World Bank",
      url: f.source?.url ?? "/datasets/",
      dataset: "worldbank-npl",
      text: exactValue(f.value, f.unit),
      points: f.points.map((p) => ({ ...p, text: exactValue(p.value, f.unit) })),
    };
  });
  return { election: seats, series, inflation };
});

/** The latest month's inflation on a year earlier, which the homepage leads with. */
async function latestInflation(): Promise<Latest> {
  const [monthly, us] = await Promise.all([
    monthlySeriesFor("cpi_inflation_monthly"),
    units(),
  ]);
  // Without it the homepage would lead with the year's average again, quietly.
  if (!monthly) throw new Error("Missing monthly inflation");
  const { latest } = monthly;
  const source = producerOf("nrb-cmefs");
  return {
    indicatorId: monthly.indicatorId,
    text: exactValue(
      latest.value,
      us.find((u) => u.unit_id === monthly.unitId),
    ),
    // "mid-Nov 2026" starts a line here.
    period:
      latest.label.charAt(0).toUpperCase() + latest.label.slice(1) + " · year on year",
    status: latest.status,
    source: source?.publisher ?? "Nepal Rastra Bank",
    url: source?.url || source?.publisher_homepage || "/datasets/",
    dataset: "nrb-cmefs",
  };
}
