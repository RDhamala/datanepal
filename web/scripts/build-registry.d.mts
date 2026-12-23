import type { SiteDataset, SiteIndicator } from "../lib/registry";

export function readSite(directory?: string): {
  datasets: Record<string, SiteDataset>;
  indicators: Record<string, SiteIndicator>;
  search: { words: string[]; pages: string[] }[];
};
export function idsWith(entries: Record<string, object>, flag: string): string[];
