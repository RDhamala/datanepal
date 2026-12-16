/**
 * The two editions of the site (ADR-0010). English is the root; Nepali is the
 * same tree under /ne/. There is no negotiation: a page knows its locale from
 * the route it was built for.
 */
export const LOCALES = ["en", "ne"] as const;
export type Locale = (typeof LOCALES)[number];
