import "./rankings.css";
import type { Metadata } from "next";
import Link from "@/components/kit/Link";
import { Rankings } from "@/components/Rankings";
import { breakdowns } from "@/lib/breakdowns";
import {
  rankAll,
  rankMeasures,
  selectRows,
  type RankData,
  type RankIndex,
  type RankPlaces,
} from "@/lib/rankings";
import index from "@/generated/rankings/index.json";
import literacy from "@/generated/rankings/literacy_rate.json";
import places from "@/generated/rankings/places.json";

export const metadata: Metadata = {
  title: "Rank local governments",
  description:
    "Sort all 753 local governments in Nepal by literacy, water, work, language, federal grants and other indicators.",
};

/*
  A link that names an indicator must not open on literacy and then change
  under the reader. The address is only readable in the browser, so this hides
  the prerendered rows before the page is drawn; Rankings takes the rule away
  once it has read the address. Same bargain as /compare/.
*/
const WAIT =
  'if(/[?&](m|c|in|sort)=/.test(location.search)){var s=document.createElement("style");' +
  's.id="rankings-wait";s.textContent=".rankings{visibility:hidden}";document.head.appendChild(s)}';

export default function RankingsPage() {
  const all = places as unknown as RankPlaces;
  const { rows, ...seed } = rankAll(all, literacy as RankData, 0);
  const first = selectRows(all, rows, { order: "high", province: "", query: "" });
  return (
    <>
      <div className="dn-page-title">
        <div>Rankings</div>
        <h1>Rank local governments</h1>
        <p>
          Sort all 753 by any census indicator, federal grants or local spending, across
          Nepal or within one province.
        </p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: WAIT }} />
      <noscript>
        <style>{".rankings{visibility:visible!important}"}</style>
        <p>
          Sorting needs JavaScript. Every local government’s figures are on its own
          page: <Link href="/places/">browse places</Link>.
        </p>
      </noscript>
      <Rankings
        measures={rankMeasures(index as unknown as RankIndex, breakdowns)}
        provinces={all.provinces}
        seed={{ ...seed, rows: first.slice(0, 25) }}
      />
      <p className="rankings-note">
        Poverty, health facilities, disasters and rainfall are not ranked here. Their
        figures are estimates or uneven records, so an order would mislead. See them on{" "}
        <Link href="/indicators/">their indicator pages</Link>. Local census figures
        cover private households. <Link href="/datasets/">Sources</Link>
      </p>
    </>
  );
}
