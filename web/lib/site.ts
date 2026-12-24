/**
 * The canonical origin, in one place.
 *
 * It appears in the sitemap, in robots.txt, in `metadataBase` and in the
 * OpenGraph tags. Four hard-coded copies of a hostname drift the moment one of
 * them is edited, and the failure is quiet: a sitemap on a stale origin lists
 * 890 URLs that 301 or 404, and nothing in the build notices because every
 * individual file is well-formed.
 *
 * No trailing slash: every consumer appends a path that starts with one.
 */
export const SITE_ORIGIN = "https://datanepal.org";

/** An absolute, trailing-slash URL for a site-relative path. */
export function siteUrl(path: string): string {
  if (!path.startsWith("/")) throw new Error(`site path must be absolute: ${path}`);
  // `trailingSlash: true` is what the CDN serves, so it is what we advertise.
  // A sitemap entry without the slash redirects, and a redirect in a sitemap
  // is a crawl error rather than a page.
  const withSlash = path.endsWith("/") ? path : `${path}/`;
  return `${SITE_ORIGIN}${withSlash}`;
}

/**
 * A meta description short enough that search results show it whole (about
 * 160 characters). Cut at the last full sentence that fits; failing that, at a
 * word, with an ellipsis. Shorter text is returned unchanged.
 */
export function metaDescription(text: string, max = 160): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const stop = Math.max(head.lastIndexOf(". "), head.endsWith(".") ? max - 1 : -1);
  if (stop >= 60) return head.slice(0, stop + 1);
  return head.slice(0, head.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}
