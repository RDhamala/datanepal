/**
 * A topic's accent and its map ramp, as CSS variables.
 *
 * Only Education has a ramp of its own so far; every other topic maps in the
 * shared sequential ramp. Validated by `npm run palette`.
 */
export const topicColor = (slug: string) => `var(--color-topic-${slug})`;

const OWN_RAMP = new Set(["education"]);

export const topicRamp = (slug?: string) =>
  [1, 2, 3, 4, 5].map((i) =>
    slug && OWN_RAMP.has(slug)
      ? `var(--color-seq-${slug}-${i})`
      : `var(--color-seq-${i})`,
  );
