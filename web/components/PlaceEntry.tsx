"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { Place, Story } from "@/lib/place-stories";
import type { Distribution } from "@/lib/data";
import type { HomeExplorer } from "./HomeExplorer";

type Props = { children: React.ReactNode; election: Distribution; series: Story[] };

// Keep the complete static profile usable offline and for direct links to its
// individual sections. Enhance bare place routes with the shared map reader.
export function PlaceEntry(props: Props) {
  const path = usePathname();
  return <PlaceView key={path} path={path} {...props} />;
}
function PlaceView({ children, path, election, series }: Props & { path: string }) {
  const [reader, setReader] = useState<{
    Explorer: typeof HomeExplorer;
    place: Place;
  }>();
  const [detail, setDetail] = useState(false);
  useEffect(() => {
    let live = true;
    const slug = path.split("/").filter(Boolean).slice(1).join("/") || "nepal";
    function sync() {
      const hash = location.hash;
      setDetail(Boolean(hash) && !["#atlas", "#indicators", "#main"].includes(hash));
    }
    sync();
    window.addEventListener("hashchange", sync);
    const places =
      slug.split("/").length === 3
        ? import("@/generated/home-local.json")
        : import("@/generated/home.json");
    Promise.all([import("./HomeExplorer"), places])
      .then(([module, items]) => {
        const place = items.default.find((p) => p.path === slug);
        if (live && place) setReader({ Explorer: module.HomeExplorer, place });
      })
      .catch(() => {
        /* The static profile remains usable if the map cannot load. */
      });
    return () => {
      live = false;
      window.removeEventListener("hashchange", sync);
    };
  }, [path]);
  useEffect(() => {
    if (!reader || !location.hash) return;
    const target = document.getElementById(location.hash.slice(1));
    target?.scrollIntoView();
  }, [detail, reader]);
  if (!reader || detail)
    return (
      <div id="profile">
        {reader && (
          <a className="dn-return" href="#atlas">
            ← Map and indicators
          </a>
        )}
        {children}
      </div>
    );
  const { Explorer, place } = reader;
  return (
    <div className="dn-home">
      <h1 className="sr-only">{place.name}</h1>
      <Explorer initial={place} election={election} series={series} />
    </div>
  );
}
