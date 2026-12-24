import type { Metadata } from "next";

/**
 * Link previews: the picture and address a shared page carries.
 *
 * The pictures are drawn at build time by `app/share/[...card]/route.ts` and
 * end in .jpg on purpose. Next's own `opengraph-image` convention exports a
 * file with no extension, which Cloudflare Pages served as
 * application/octet-stream with nosniff: a picture that an app is entitled
 * to refuse.
 */

export const PICTURE = { width: 1200, height: 630 };

/** The picture for every page that is not a place. */
export const SITE_PICTURE = {
  ...PICTURE,
  url: "/share/datanepal.jpg",
  type: "image/jpeg",
  alt: "DataNepal: Nepal, in data",
};

/** `/np/bagmati/kathmandu/` is pictured at `/share/np/bagmati/kathmandu.jpg`. */
export function picturePath(href: string): string {
  return `/share${href.replace(/\/$/, "")}.jpg`;
}

/**
 * Open Graph block for a place page. A page's block replaces the layout's
 * whole, so the address and site name are repeated here.
 */
export function placePreview(href: string, title: string): Metadata["openGraph"] {
  return {
    url: "./",
    siteName: "DataNepal",
    type: "website",
    images: [
      {
        ...PICTURE,
        url: picturePath(href),
        type: "image/jpeg",
        alt: `${title}: population and location map`,
      },
    ],
  };
}
