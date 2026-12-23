import type { SourceDataset } from "./data";
import { requiredCredit } from "./licence";
import { siteUrl } from "./site";

/**
 * How a page asks to be cited: DataNepal as where the figure was read, and
 * the publisher as who produced it. Never a person or an organisation behind
 * the site.
 */
export type Citation = { text: string; url: string };

const cite = (title: string, source: string, path: string): Citation => ({
  text: `DataNepal, “${title}”. ${source}.`,
  url: siteUrl(path),
});

/**
 * A place page draws on up to nine datasets, so its line speaks for the
 * census figures it leads with and says so. The others name their source
 * beside the figure.
 */
export const citePlace = (title: string, path: string) =>
  cite(title, "2021 census figures: National Statistics Office, Nepal", path);

type Source = Pick<
  SourceDataset,
  | "publisher"
  | "vintage"
  | "licence"
  | "retrieved"
  | "acquired_indirectly"
  | "acquired_from"
>;

function credit(s: Source): string {
  // Terms that dictate their own wording get it, with the producer named.
  const required = requiredCredit(s);
  if (required) return `${s.publisher}, from ${required}`;
  const via =
    s.acquired_indirectly && s.acquired_from !== s.publisher
      ? `, via ${s.acquired_from}`
      : "";
  return `${s.publisher}${via} (${s.vintage.replace("-", "–")})`;
}

export function citeIndicator(title: string, sources: Source[], path: string) {
  if (!sources.length) throw new Error(`No source to cite for ${title}`);
  const label = sources.length > 1 ? "Original sources" : "Original source";
  return cite(title, `${label}: ${sources.map(credit).join("; ")}`, path);
}

/** What the button copies: the printed line, its address and today's date. */
export function copied({ text, url }: Citation, today: Date): string {
  const date = today.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return `${text} ${url} (accessed ${date})`;
}
