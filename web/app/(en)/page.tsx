import { readerData } from "@/lib/reader";
import { HomeExplorer } from "@/components/HomeExplorer";
import "./home.css";
import "./charts.css";

export default async function Home() {
  const data = await readerData();
  return (
    <div className="dn-home">
      <h1 className="sr-only">DataNepal. Official statistics by place and topic</h1>
      <HomeExplorer {...data} />
    </div>
  );
}
