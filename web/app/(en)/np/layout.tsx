import { readerData } from "@/lib/reader";
import { PlaceEntry } from "@/components/PlaceEntry";
import "../home.css";
import "../charts.css";

export default async function PlaceLayout({ children }: { children: React.ReactNode }) {
  const release = await readerData();
  return <PlaceEntry {...release}>{children}</PlaceEntry>;
}
