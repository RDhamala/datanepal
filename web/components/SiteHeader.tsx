"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "@/components/Search";
import { ROLE } from "@/components/editorial/system";
import { t, type Locale } from "@/lib/i18n";
import { otherEdition } from "@/lib/i18n/paths";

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
  experience, which is worse than an absence. Search and language switching go
  in when they work, not as affordances.

  The header's own search stays hidden on narrow screens specifically on the
  homepage, which already carries a second, more prominent search box in its
  hero one scroll below -- on mobile the two sat close enough together to read
  as a mistake rather than a hierarchy. Every other page has only the header's,
  so it stays.
*/

/*
  Five slots, one question each.

  Topics held the sixth and answered the same question as Indicators: both
  listed the same ten topics with the same indicators and the same headline
  values. Topic is a filter on /indicators/ now, and /topics/ redirects there.
  Individual topic pages keep their URLs -- they are hubs with charts and a
  ranking, and every place page links to one -- they simply stop competing
  with Indicators for the same reader.
*/
/*
  Three destinations, not five.

  Compare and Datasets were in the primary nav and neither is a browse
  destination. Compare covers 5 of 36 indicators -- really three distinct ones,
  since population, population aged 5+ and literate population are the same
  census count sliced differently -- so top-level billing promises a tool the
  data cannot back. Datasets is a reference: it is where licences, publishers
  and retrieval dates live, and it is linked from the provenance line under
  every figure on the site, which is the moment a reader actually wants it.

  Both keep their routes and move to the footer. Nothing 404s.
*/
const NAV = [
  { href: "/places/", label: "Places" },
  { href: "/indicators/", label: "Indicators" },
  { href: "/about/", label: "About" },
];

/*
  The Nepali edition's header (ADR-0010, preview). It links only to pages the
  edition has, which today are the place pages, plus the same page in
  English. Search is left out until its index carries Nepali names: an
  English-only search box on a Nepali page is the half-translated experience
  the ADR forbids. The English header does not link here until launch.
*/
function NeHeader({ path }: { path: string }) {
  return (
    <header className="border-line bg-surface/90 sticky top-0 z-40 border-b backdrop-blur">
      <div className="max-w-page mx-auto flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3.5 sm:px-8">
        <Link href="/ne/np/" className="group flex items-baseline gap-2.5 no-underline">
          <span className="text-ink ne text-[19px] leading-none font-semibold">
            {t("ne", "site.name")}
          </span>
        </Link>
        <nav aria-label={t("ne", "nav.main")} className="sm:ml-auto">
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px]">
            <li>
              <Link
                href="/ne/np/"
                className="text-ink-soft hover:text-ink no-underline"
              >
                {t("ne", "nav.places")}
              </Link>
            </li>
            <li>
              {/* A different root layout, so a full load either way; a plain
                  anchor says so. */}
              <a
                href={otherEdition(path, "ne")}
                hrefLang="en"
                lang="en"
                className="text-ink-soft hover:text-ink no-underline"
              >
                {t("ne", "edition.switchTo")}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

export function SiteHeader({ locale = "en" }: { locale?: Locale }) {
  const path = usePathname();
  if (locale === "ne") return <NeHeader path={path} />;
  const isHome = path === "/";

  return (
    <header className="border-line bg-surface/90 sticky top-0 z-40 border-b backdrop-blur">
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

        <nav
          aria-label="Main"
          className="order-3 w-full lg:order-none lg:ml-auto lg:w-auto"
        >
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px]">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="text-ink-soft hover:text-ink no-underline hover:underline"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Header search stays narrow; the homepage carries the prominent one,
            so it hides here below lg on that one page rather than doubling it. */}
        <div
          className={`order-2 ml-auto w-full max-w-64 lg:order-none lg:ml-0 lg:block ${
            isHome ? "hidden" : ""
          }`}
        >
          <Search placeholder="Search…" />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ locale = "en" }: { locale?: Locale }) {
  if (locale === "ne") return <NeFooter />;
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
                <Link href="/indicators/">Indicators</Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">Data</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/datasets/">Data downloads</Link>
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

function NeFooter() {
  return (
    <footer className="border-line mt-16 border-t">
      <div className="max-w-page mx-auto px-5 py-10 sm:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="text-ink ne text-[17px] font-semibold">
              {t("ne", "site.name")}
            </span>
            <p className="text-ink-faint mt-2 max-w-xs text-[13px]">
              {t("ne", "site.tagline")}
            </p>
          </div>
          <div>
            <h2 className="text-label text-ink-faint mb-2">
              {t("ne", "footer.explore")}
            </h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/ne/np/">{t("ne", "nav.places")}</Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="text-label text-ink-faint mb-2">{t("ne", "footer.data")}</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                {/* Downloads are the same files in both editions (ADR-0010). */}
                <a href="/data/observations.parquet" download>
                  {t("ne", "nav.allObservations")}
                </a>
              </li>
              <li>
                <a href="/data/manifest.json" download lang="en">
                  manifest.json
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="text-label text-ink-faint mb-2">
              {t("ne", "footer.about")}
            </h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <a
                  href="https://github.com/RDhamala/datanepal"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {t("ne", "nav.source")}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <p className="border-line text-ink-faint mt-8 border-t pt-6 text-[12px]">
          {t("ne", "site.licence")}
        </p>
      </div>
    </footer>
  );
}
