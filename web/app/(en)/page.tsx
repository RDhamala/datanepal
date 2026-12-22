import {
  country,
  distributionsFor,
  indicators,
  metricMapFor,
  places,
  topics,
} from "@/lib/data";
import { nationalFigures } from "@/lib/editorial";
import { exactValue } from "@/lib/findings";
import { HomeExplorer } from "@/components/HomeExplorer";
import "./home.css";

export default async function Home() {
  const [all, np, catalogue, groups] = await Promise.all([
    places(),
    country(),
    indicators(),
    topics(),
  ]);
  if (!np) throw new Error("Missing country");
  const [map, distributions, figures] = await Promise.all([
    metricMapFor(
      all.filter((place) => place.place_type === "district"),
      ["literacy_rate"],
      { maxWidth: 840, maxHeight: 560 },
    ),
    distributionsFor(np.place_id),
    nationalFigures(
      catalogue
        .filter((i) => i.dataset_id === "worldbank-npl")
        .map((i) => i.indicator_id),
    ),
  ]);
  const seats = distributions.find((d) => d.indicatorId === "hor_fptp_seats_won");
  if (!map || map.features.length !== 77 || !seats)
    throw new Error("Incomplete home release");
  const series = figures.map((f) => {
    const indicator = catalogue.find((i) => i.indicator_id === f.indicatorId);
    const topic =
      groups.find((t) => t.topic_id === indicator?.topic_id)?.name_en ?? "Economy";
    return {
      id: f.indicatorId,
      title: f.label,
      topic: topic.split(" & Climate")[0],
      note: f.definition ?? "",
      period: f.period,
      status: f.status ?? "Reported",
      source: f.source?.publisher ?? "World Bank",
      url: f.source?.url ?? "/datasets/",
      text: exactValue(f.value, f.unit),
      points: f.points.map((p) => ({ ...p, text: exactValue(p.value, f.unit) })),
    };
  });
  return (
    <div className="dn-home">
      <h1 className="sr-only">DataNepal. Official statistics by place and topic</h1>
      <HomeExplorer
        features={map.features}
        width={map.width}
        height={map.height}
        election={seats}
        series={series}
      />
    </div>
  );
}
