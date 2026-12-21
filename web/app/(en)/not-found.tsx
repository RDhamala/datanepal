import Link from "@/components/kit/Link";
import { Search } from "@/components/Search";
import { ROLE } from "@/components/editorial/system";

/*
  The page a lost visitor actually lands on -- broken links, old bookmarks,
  typos in a P-code-shaped URL -- deserves more than Next's bare default. It
  had none of the site's own voice: no search, no way back, not even the
  footer's links close enough to read without hunting.

  Same job as every other page: say what happened, then hand back the two
  ways anyone finds anything here -- search, or one of the three browse
  entry points.
*/

export default function NotFound() {
  return (
    <div className="py-12">
      <p className="text-ink-faint mb-2 text-[13px]">Error 404</p>
      <h1
        className="text-ink text-[clamp(2.25rem,1.8rem+2.2vw,3.25rem)] leading-[0.98] font-semibold tracking-[-0.035em]"
        style={ROLE.display}
      >
        Page not found
      </h1>
      <p className="text-ink-soft mt-3 max-w-prose text-[15px] leading-relaxed">
        Nothing is published at this address. It may have moved, or the link may have a
        typo. Search for what you were after.
      </p>

      <div className="mt-8 max-w-lg">
        <Search
          size="large"
          placeholder="Search a place, topic or dataset"
          examples={["Kathmandu", "inflation", "Dhanusa", "population"]}
        />
      </div>

      <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-2 text-[14px]">
        <li>
          <Link href="/">Home</Link>
        </li>
        <li>
          <Link href="/places/">Places</Link>
        </li>
        <li>
          <Link href="/compare/">Compare places</Link>
        </li>
        <li>
          <Link href="/indicators/">Indicators</Link>
        </li>
        <li>
          <Link href="/datasets/">Data catalogue</Link>
        </li>
      </ul>
    </div>
  );
}
