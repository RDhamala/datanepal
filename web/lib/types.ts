/**
 * Types shared between the server-only data layer and client components.
 *
 * A separate module because lib/data.ts imports node:fs and hyparquet, so a
 * client component cannot import from it even for a type. Keeping the shapes
 * here means the interactive map and the build-time reader agree on them.
 */

export type Unit = {
  unit_id: string;
  unit_kind: string;
  symbol: string | null;
  /** Nepali name and symbol, from the units catalog: published data, not
      shown on the site (ADR-0014). In the symbol, {n} marks where the number
      goes when Nepali puts the unit first. */
  name_ne?: string | null;
  symbol_ne?: string | null;
  /** Whether a fluent reader has approved the two fields above. */
  ne_reviewed?: boolean;
  name_en: string;
  currency_code: string | null;
  price_basis: string | null;
};
