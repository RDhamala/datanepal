import type { Metadata } from "next";
import NotFound from "../not-found";

/*
  The site's 404, rendered as an ordinary page so it keeps the layout.

  With two root layouts (ADR-0012: <html lang> differs by edition), Next 15.1
  has no root layout to wrap app/not-found in and emits a bare default as
  404.html: no header, no styles, no lang. scripts/place-404.mjs moves this
  page's output to out/404.html after the build and removes the route, so it
  is never served at its own URL. Revisit when Next's global-not-found lands.
*/
export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default NotFound;
