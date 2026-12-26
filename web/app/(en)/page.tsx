import { readerData } from "@/lib/reader";
import { HomeExplorer } from "@/components/HomeExplorer";
import { JsonLd } from "@/components/kit/StructuredData";
import { websiteLd } from "@/lib/seo";
import "./home.css";
import "./charts.css";

export default async function Home() {
  const data = await readerData();
  return (
    <div className="dn-home">
      <JsonLd data={websiteLd} />
      <h1 className="sr-only">
        DataNepal. Official statistics for Nepal by place and topic
      </h1>
      <HomeExplorer {...data} />
    </div>
  );
}
