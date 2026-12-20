"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "@/components/Search";
import { ROLE } from "@/components/editorial/system";

/*
  Global header.

  The bilingual lockup is the brand decision: "DataNepal" and "तथ्याङ्क नेपाल"
  sit on one baseline separated by a hairline rule, at comparable optical
  weight. Devanagari is set one step larger than the Latin because its x-height
  is smaller — equal point size does not read as equal. This is deliberately
  not a wordmark with a grey translation underneath it.

  तथ्याङ्क नेपाल means "Statistics Nepal": native vocabulary, institutional
  register, not a transliteration of an English name.

  Navigation is four items and links only to pages that exist. A nav entry
  pointing at an unbuilt Compare page or a non-functional search box is a dead
  experience, which is worse than an absence. The site is English (ADR-0014);
  the Devanagari half of the lockup is the name, not a language switch.

  The header's own search is left out on the homepage, which carries one
  large search in its hero at every width -- two boxes on one screen read as
  a mistake rather than a hierarchy. Every other page has only the header's,
  so it stays.
*/

/*
  Four destinations, each named for what a reader finds there.

  Places, Topics, Compare and Data. "Topics" is the grouped indicators view
  at /indicators/ -- /topics/ still redirects there and each topic hub keeps
  its own URL, so this renames a door rather than adding a second index.
  Compare and Data are back in the primary nav because the questions they
  answer ("how does this place compare?", "can I take the numbers away?")
  are the two a reader on a phone could not find from the footer. About and
  corrections stay in the footer, which is where a reader looks for them.
*/
const NAV = [
  { href: "/places/", label: "Places" },
  { href: "/indicators/", label: "Topics" },
  { href: "/compare/", label: "Compare" },
  { href: "/datasets/", label: "Data" },
];

export function SiteHeader() {
  const path = usePathname();
  const isHome = path === "/";

  return (
    <header
      className="border-line bg-surface/90 sticky top-0 z-40 border-b backdrop-blur"
      data-home={isHome || undefined}
    >
      <div className="max-w-page mx-auto flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3.5 sm:px-8">
        <Link href="/" className="group flex items-baseline gap-2.5 no-underline">
          <span
            className="text-ink text-[19px] font-semibold tracking-[-0.02em]"
            style={ROLE.masthead}
          >
            DataNepal
          </span>
          <span aria-hidden className="bg-line-strong h-4 w-px self-center" />
          <span
            lang="ne"
            className="text-ink-soft group-hover:text-ink ne text-[18px] font-medium"
          >
            तथ्याङ्क नेपाल
          </span>
        </Link>

        {isHome && (
          <details
            className="home-menu"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (next && !event.currentTarget.contains(next)) {
                event.currentTarget.open = false;
              }
            }}
          >
            <summary>
              Menu <span aria-hidden="true">☰</span>
            </summary>
            <nav aria-label="Main">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href}>
                  {item.label}
                </Link>
              ))}
            </nav>
          </details>
        )}

        <nav
          aria-label="Main"
          className="order-3 w-full lg:order-none lg:ml-auto lg:w-auto"
        >
          <ul className="-my-2 flex flex-wrap items-center gap-x-5 text-[14px] lg:my-0 lg:text-[13px]">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={
                    path.startsWith(item.href) ||
                    (item.href === "/indicators/" && path.startsWith("/topics/"))
                      ? "page"
                      : undefined
                  }
                  className="text-ink-soft hover:text-ink aria-[current=page]:text-ink inline-block py-2.5 no-underline hover:underline lg:py-1"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Header search stays narrow; the homepage carries the one large
            search, so the header's is left out there at every width rather
            than doubling it. Every other page keeps it. */}
        {!isHome && (
          <div className="order-2 ml-auto w-full max-w-64 lg:order-none lg:ml-0">
            <Search placeholder="Search…" />
          </div>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-line mt-16 border-t">
      <div className="max-w-page mx-auto px-5 py-10 sm:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-baseline gap-2">
              <span
                className="text-ink text-[16px] font-semibold"
                style={ROLE.masthead}
              >
                DataNepal
              </span>
              <span lang="ne" className="text-ink-soft ne text-[15px]">
                तथ्याङ्क नेपाल
              </span>
            </div>
            <p className="text-ink-faint mt-2 max-w-xs text-[13px]">
              Open, documented public data for Nepal. Aggregates only: this platform
              does not publish personal data.
            </p>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">Explore</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/places/">Places</Link>
              </li>
              <li>
                <Link href="/compare/">Compare places</Link>
              </li>
              <li>
                <Link href="/indicators/">Topics and indicators</Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">Data</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/datasets/">Data catalogue</Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">About</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/about/">About DataNepal</Link>
              </li>
              <li>
                <Link href="/about/#maps">Map boundaries and credits</Link>
              </li>
              <li>
                <Link href="/about/#corrections">Report a wrong figure</Link>
              </li>
              <li>
                <a
                  href="https://github.com/RDhamala/datanepal"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Source code
                </a>
              </li>
            </ul>
          </div>
        </div>

        <p className="border-line text-ink-faint mt-8 border-t pt-6 text-[12px]">
          Code is MIT-licensed. Each dataset carries its own licence and attribution,
          listed on every page that uses it and in the dataset catalogue.
        </p>
      </div>
    </footer>
  );
}
