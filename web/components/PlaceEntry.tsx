"use client";

import { useEffect, useState } from "react";
import type { Place, Story } from "@/lib/place-stories";
import type { Distribution } from "@/lib/data";
import { HomeExplorer, type Nearby } from "./HomeExplorer";

const mapViews = ["#atlas", "#indicators", "#main"];
// The profile is the second half of the page, so on a slow connection a link to
// one of its sections would show the map until it arrived. This runs first.
const early = `if(location.hash&&!${JSON.stringify(mapViews)}.includes(location.hash))document.documentElement.dataset.view="profile"`;

type Props = {
  children: React.ReactNode;
  place: Place;
  nearby?: Nearby;
  election: Distribution;
  series: Story[];
};

/**
 * A place page is two views of one place: the map reader, and the complete
 * profile that its section links (#education, #sources) open.
 *
 * Both are in the page as it is served, and the stylesheet shows the one the
 * address asks for (`#profile` rules in home.css). The map used to be drawn
 * only once its script had arrived, so a phone showed the profile, then threw
 * it away. Once the script is running, only the view in use is kept.
 */
export function PlaceEntry({ children, place, nearby, election, series }: Props) {
  const [detail, setDetail] = useState<boolean>();
  useEffect(() => {
    function sync() {
      const hash = location.hash;
      setDetail(Boolean(hash) && !mapViews.includes(hash));
    }
    sync();
    delete document.documentElement.dataset.view;
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (detail === undefined || !location.hash) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [detail]);
  return (
    <>
      {detail === undefined && <script dangerouslySetInnerHTML={{ __html: early }} />}
      {!detail && (
        <div className="dn-home" key="map">
          <h1 className="sr-only">{place.name}</h1>
          <HomeExplorer {...{ initial: place, nearby, election, series }} />
        </div>
      )}
      {detail !== false && (
        <div id="profile" key="profile">
          {detail && (
            <a className="dn-return" href="#atlas">
              ← Map and indicators
            </a>
          )}
          {children}
        </div>
      )}
    </>
  );
}
