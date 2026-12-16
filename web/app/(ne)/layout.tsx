import type { Metadata } from "next";
import "../globals.css";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { t } from "@/lib/i18n";
import { SITE_ORIGIN } from "@/lib/site";

/*
  The Nepali edition's root layout (ADR-0010).

  A second root layout rather than a flag on the first, because <html lang>
  belongs to the root layout and a static export has no request to read a
  language from. Next treats the two editions as separate apps: moving
  between them is a full page load, which is what a change of language is.

  PREVIEW. Every page here is noindex and none is in the sitemap, and the
  English edition does not link here, until every dictionary entry and unit
  is reviewed by a fluent reader. Flipping that is the launch, and it
  happens here and in app/sitemap.ts, not page by page.
*/
export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: t("ne", "site.name"),
    template: `%s · ${t("ne", "site.name")}`,
  },
  description: t("ne", "site.tagline"),
  robots: { index: false, follow: false },
};

export default function NeRootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ne">
      <head>
        {/* The Devanagari face carries every line of this edition. */}
        <link
          rel="preload"
          href="/fonts/noto-sans-devanagari-devanagari.woff2"
          as="font"
          type="font/woff2"
          crossOrigin=""
        />
      </head>
      <body className="ne flex min-h-screen flex-col">
        <a
          href="#main"
          className="bg-surface-raised border-line sr-only rounded border px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        >
          {t("ne", "site.skip")}
        </a>
        <SiteHeader locale="ne" />
        <main
          id="main"
          className="max-w-page mx-auto w-full flex-1 px-5 py-10 sm:px-8 sm:py-14"
        >
          {children}
        </main>
        <SiteFooter locale="ne" />
      </body>
    </html>
  );
}
