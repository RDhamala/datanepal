import type { Metadata } from "next";
import Link from "@/components/kit/Link";
import { Suspense } from "react";
import {
  CompareExample,
  CompareExplorer,
  type Index,
} from "@/components/CompareExplorer";
import compareIndex from "@/generated/compare-index.json";
import { PageHead } from "@/components/kit/PageHead";

/*
  The comparison a reader actually arrives with.

  Every place page could already compare its own children, and that is the
  comparison the data made easy rather than the one anybody asks. Humla
  against Kathmandu is two districts in different provinces. A ward officer
  checking their municipality against the three next to it is four places
  under three parents. Neither was expressible anywhere on this site, and the
  data supported both the whole time -- compareFor has always taken an
  arbitrary list of places; nothing ever passed it one.

  The page itself is a shell. Selection and rendering are client-side because
  a static export has no server to ask which places a reader wants, and the
  selection lives in the URL so a comparison can be sent to somebody.
*/

export const metadata: Metadata = {
  title: "Compare places",
  description:
    "Put any two to five places in Nepal side by side, whether provinces, districts " +
    "or local governments, on every measure published for all of them.",
};

/** Nepal and its largest district, so the page demonstrates itself rather
 *  than opening on an empty frame. Any `?p=` in the address replaces this. */
const EXAMPLE = ["bagmati/kathmandu", "bagmati/lalitpur"];

/*
  The example's rows, and Nepal's for the "Add Nepal" button, cut from the
  index here at build time. This file is a server component, so the whole
  index is read during the build and only these rows reach the page.
*/
const index = compareIndex as unknown as Index;
const seed: Index = {
  period: index.period,
  measures: index.measures,
  places: index.places.filter((r) => r[0] === "nepal" || EXAMPLE.includes(r[0])),
};

/*
  A link someone sent -- ?p=karnali/humla,bagmati/kathmandu -- must not open
  on the example and then change under the reader once scripts arrive. The
  address is only readable in the browser, so this runs before the page is
  drawn and swaps the prerendered example for the loading line. It adds a
  style to <head> rather than a class to <html>: React does not mind a node
  added to the head, and would object to an attribute it did not render.
*/
const HIDE_EXAMPLE_FOR_SHARED_LINKS =
  'if(/[?&][pm]=/.test(location.search)){var s=document.createElement("style");' +
  's.textContent=".compare-example-seed{display:none}.compare-example-wait{display:block}";' +
  "document.head.appendChild(s)}";

export default function ComparePage() {
  return (
    <>
      <PageHead
        crumbs={[
          { name: "Nepal", href: "/" },
          { name: "Places", href: "/places/" },
        ]}
        title="Compare places"
        titleNe="स्थान तुलना"
        lede="Two to five places, side by side. Search in English or Nepali."
      />

      {/*
        useSearchParams needs a Suspense boundary to prerender, and the
        fallback is what a reader sees until the page hydrates -- several
        seconds on 3G. It is the example comparison itself, drawn from the
        seed, rather than a loading line.
      */}
      <script dangerouslySetInnerHTML={{ __html: HIDE_EXAMPLE_FOR_SHARED_LINKS }} />
      {/*
        A reader with scripts off never gets past this, so it says so rather
        than showing "Loading places…" forever. Comparing needs the 141 KB
        index fetched and filtered in the browser; unlike the rest of the
        site, this one route genuinely cannot be static.
      */}
      <noscript>
        <p className="text-ink-soft max-w-prose text-[14px] leading-relaxed">
          Comparing places needs JavaScript: the list of 838 places is fetched and
          filtered in your browser. Every place has its own page with the same measures,
          set against its district, province and Nepal:{" "}
          <Link href="/places/">browse places</Link>.
        </p>
      </noscript>

      {/*
        The reserved height is what keeps this from being the only page on the
        site with a layout shift. The fallback is one line and the explorer it
        becomes is a search box, two chips and a six-column table, so the swap
        moved the footer by most of a screen -- CLS 0.115, against a 0.1 budget.

        A floor, not a fixed height: the table grows with each place added, and
        it should.
      */}
      <div className="min-h-[34rem] sm:min-h-[30rem]">
        <Suspense
          fallback={
            <>
              <div className="compare-example-seed">
                <CompareExample initial={EXAMPLE} seed={seed} />
              </div>
              <p className="compare-example-wait text-ink-faint hidden text-[14px]">
                Loading places…
              </p>
            </>
          }
        >
          <CompareExplorer initial={EXAMPLE} seed={seed} />
        </Suspense>
      </div>
    </>
  );
}
