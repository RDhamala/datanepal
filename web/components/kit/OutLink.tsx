import type { ComponentPropsWithoutRef } from "react";

/**
 * A link to someone else's website. It opens in a new tab, because many of the
 * publishers' sites are slow and a reader who follows one in the same tab loses
 * the page they were reading while it loads. `scripts/check-links.mjs` fails the
 * build if an outside link is written as a plain `<a>`.
 */
export function OutLink(props: ComponentPropsWithoutRef<"a">) {
  return <a {...props} target="_blank" rel="noopener noreferrer" />;
}
