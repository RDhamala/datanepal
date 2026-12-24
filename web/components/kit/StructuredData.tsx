import { siteUrl } from "@/lib/site";

/*
  schema.org markup for search engines: a breadcrumb trail on every page that
  draws one, and a Dataset on each indicator page, which is what makes it
  eligible for Google Dataset Search. It restates what the page already shows
  and claims nothing the page does not.
*/

/** One JSON-LD block. "<" is escaped so no value can close the script tag. */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

/**
 * The visible trail as a BreadcrumbList. The last entry is the page itself,
 * which carries no link, as schema.org allows for the current page.
 */
export function BreadcrumbLd({
  trail,
  current,
}: {
  trail: { name: string; href: string }[];
  current: string;
}) {
  const items = [...trail.map((c) => ({ ...c })), { name: current, href: null }];
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.href === "/" ? "Home" : c.name,
          ...(c.href ? { item: siteUrl(c.href) } : {}),
        })),
      }}
    />
  );
}
