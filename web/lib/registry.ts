import type { ComponentType } from "react";
import type { Indicator, Place } from "./data";
import site from "../generated/site.json";

/*
  What each dataset tells the site about itself, from web/datasets/<name>/.
  scripts/build-registry.mjs gathers the folders; docs/adr/0022 says why a
  dataset is a folder and not a line in a dozen shared lists.
*/

export type SiteDataset = {
  /** Its short name on the sources page. */
  title?: string;
  /** Kept off every reader page by the generic accessors, with the reason in
   *  lib/data.ts. */
  held?: boolean;
  /** Drawn only by a view of its own, never by a generic chart. */
  ownView?: boolean;
};

export type SiteIndicator = {
  /** Held from the generic accessors, but has a page drawn by its own view. */
  ownView?: boolean;
  /** False for one that is published but has no page. */
  page?: false;
  /** The deepest level with figures, for one that goes below the nation. */
  reaches?: "constituency" | "market" | "province" | "district" | "local";
};

export const siteDatasets = site.datasets as Record<string, SiteDataset>;
export const siteIndicators = site.indicators as Record<string, SiteIndicator>;

export const idsWith = <T extends object>(
  entries: Record<string, T>,
  flag: keyof T,
): string[] => Object.keys(entries).filter((id) => entries[id][flag]);

/** Indicators no generic accessor may show: drawn by a view of their own, or
 *  only inside another indicator's. */
export const heldIds = (entries: Record<string, SiteIndicator>): string[] =>
  Object.keys(entries).filter(
    (id) => entries[id].ownView || entries[id].page === false,
  );

/** web/datasets/<name>/data.ts */
export type DatasetPlaceData = {
  /** The datasets the place section cites. */
  datasets: string[];
  /** Whether this dataset has figures to show on a place's page. */
  onPlace: (place: Place, ancestors: Place[]) => Promise<boolean>;
};

export type PlaceSection = {
  id: string;
  label: string;
  /** Where it stands among the page's topics, lowest first. */
  order: number;
  /** Left out where this is false; always shown when there is no rule. */
  shows?: (place: Place, ancestors: Place[]) => Promise<boolean>;
  Section: ComponentType<{ place: Place; ancestors: Place[] }>;
};

export type TopicSection = {
  /** The topic's slug. */
  topic: string;
  id: string;
  label: string;
  order: number;
  Section: ComponentType<object>;
};

/** web/datasets/<name>/sections.tsx */
export type DatasetSections = {
  /** Indicators with a page of their own in place of the usual profile. */
  indicatorPages?: Record<string, ComponentType<{ indicator: Indicator }>>;
  topicSections?: TopicSection[];
  placeSections?: PlaceSection[];
};
