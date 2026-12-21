/*
  Media queries must be written in a form the oldest phones we serve can read.

  Range syntax -- `@media (width < 48rem)` -- arrived in Safari 16.4 and
  Chrome 104. A browser older than that does not fall back to anything: it
  discards the whole block. Nearly every range query here was a phone rule, so
  an iPhone 7 or 6s, which stops at iOS 15, drew the desktop header at 375px
  and lost its Menu and Search buttons off the right edge.

  Tailwind's own breakpoints are lowered to `min-width` by its compiler. The
  hand-written stylesheets (site.css, home.css, the place CSS) are not, so this
  checks what ships rather than the source: `not all and (min-width: X)` is
  the exact equivalent of `width < X` in the older grammar.
*/
import { readFileSync, globSync } from "node:fs";

const RANGE = /@media[^{]*\(\s*(?:min-|max-)?(?:width|height)\s*[<>=]/g;

const failures = [];
for (const file of globSync("out/_next/static/css/*.css")) {
  const css = readFileSync(file, "utf8");
  for (const m of css.matchAll(RANGE)) failures.push(`${file}: ${m[0]}`);
}

if (globSync("out/_next/static/css/*.css").length === 0) {
  console.error(
    "check-media: no stylesheets under out/_next/static/css -- run next build first",
  );
  process.exit(1);
}
if (failures.length) {
  console.error(
    `check-media: ${failures.length} media ${failures.length === 1 ? "query uses" : "queries use"} range syntax, ` +
      "which Safari before 16.4 ignores entirely. Write `not all and (min-width: X)` for `width < X` " +
      "and `(min-width: X)` for `width >= X`.",
  );
  for (const f of failures.slice(0, 20)) console.error("  " + f);
  process.exit(1);
}
console.log("check-media ok — no range-syntax media queries in the shipped CSS");
