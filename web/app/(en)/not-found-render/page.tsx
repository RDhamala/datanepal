import type { Metadata } from "next";
import NotFound from "../not-found";

/*
  The site's 404, rendered as an ordinary page so it keeps the layout.

  The root layout lives in the (en) route group, a leftover of the two-edition
  layout (ADR-0012, withdrawn by ADR-0014), so Next 15.1 has no root layout to
  wrap app/not-found in and emits a bare default as 404.html: no header, no
  styles, no lang. Moving the layout to app/ would retire this workaround. scripts/place-404.mjs moves this
  page's output to out/404.html after the build and removes the route, so it
  is never served at its own URL. Revisit when Next's global-not-found lands.
*/
export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
  // Served as 404.html for every missing URL, so it has no address of its own
  // to be canonical for; the layout's "./" would name /not-found-render/.
  alternates: { canonical: null },
};

export default NotFound;
