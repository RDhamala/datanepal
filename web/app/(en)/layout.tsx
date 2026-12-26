import type { Metadata } from "next";
import "../globals.css";
import "../site.css";
import { PhoneTabs, SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { siteRevision } from "@/lib/revision";
import { SITE_PICTURE } from "@/lib/share";
import { SITE_ORIGIN } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  /*
    Every page names itself as canonical. "./" resolves against each page's own
    path, so this one line covers all 900 routes, and a page that needs to
    point elsewhere (/topics/, a 301 to /indicators/) overrides it. Without
    it, a crawler that reaches a page by a variant URL -- a query string, a
    missing trailing slash -- may index the variant. check-sitemap.mjs
    asserts that every advertised page's canonical is its own sitemap URL.
  */
  alternates: { canonical: "./" },
  title: {
    default: "DataNepal: Official statistics for Nepal",
    template: "%s — DataNepal",
  },
  description:
    "Official statistics for Nepal: population, economy, education, health, elections and more, down to all 753 local governments, each figure with its source.",
  /*
    No title, description or url here. A page's Open Graph block replaces its
    parent's whole, and only place pages set one (lib/share.ts, for their own
    picture), so whatever is written here is what every other page claims to be. It said url: SITE_ORIGIN and title "DataNepal",
    so a link to Simkot shared on Facebook or WhatsApp previewed as the
    homepage, and Facebook, which treats og:url as the page's identity,
    counted it as a share of the homepage. Left out, Next fills og:title and
    og:description from each page's own title and description, and the url
    resolves like the canonical above.
  */
  openGraph: {
    url: "./",
    siteName: "DataNepal",
    type: "website",
    images: [SITE_PICTURE],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const revision = siteRevision();
  return (
    <html lang="en" data-theme="light">
      <head>
        {revision && <meta name="datanepal-revision" content={revision} />}
        {/*
          The Devanagari subset, preloaded.

          It is the one face a Nepali name needs and the only one on the
          critical path: every page carries bilingual chrome, so waiting for
          the stylesheet to be parsed before the request starts is a visible
          swap. The Latin subsets are not preloaded -- they cover punctuation
          inside Nepali strings and arrive in time.

          Hand-written because the faces are declared in globals.css now
          rather than generated. The generator emitted exactly this link, for
          exactly this file.
        */}
        <link
          rel="preload"
          href="/fonts/noto-sans-devanagari-nepali.woff2"
          as="font"
          type="font/woff2"
          crossOrigin=""
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="bg-surface-raised border-line sr-only rounded border px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>

        <SiteHeader />

        <main
          id="main"
          tabIndex={-1}
          className="max-w-page mx-auto w-full flex-1 px-5 py-10 sm:px-8 sm:py-14"
        >
          {children}
        </main>

        <SiteFooter />
        <PhoneTabs />
      </body>
    </html>
  );
}
