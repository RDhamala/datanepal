export const readerBlue = "#185596";
export const readerRamp = [
  "#e3eefe",
  "#b9d5ff",
  "#89b5f5",
  "#558ee0",
  "#3069c6",
  "#174ca5",
  "#0c2c68",
];

/**
 * A topic's accent and its map ramp, as CSS variables.
 *
 * Topics with a dedicated map ramp use its five steps. The rest share blue. Validated by `npm run palette`.
 */
export const topicColor = (slug: string) => `var(--color-topic-${slug})`;

const OWN_RAMP = new Set(["education", "infrastructure", "health", "labour"]);

export const topicRamp = (slug?: string) =>
  [1, 2, 3, 4, 5].map((i) =>
    slug && OWN_RAMP.has(slug)
      ? `var(--color-seq-${slug}-${i})`
      : `var(--color-seq-${i})`,
  );
