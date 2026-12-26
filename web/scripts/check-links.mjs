/*
  Every link to another website opens in a new tab.

  Many of the publishers' sites are slow. In the same tab, a reader who follows
  a source loses the page they were reading for as long as that site takes.
  components/kit/OutLink.tsx is how such a link is written.

  The emitted HTML is checked first, because the address is usually data. A link
  that only appears after a tap is not in the HTML, so the components are read
  too, for a plain <a> given a web address or somebody's `url`.

  A figure on a map or place page names its source and links to that source's
  entry on the Sources page instead. Each such link has to land on an entry, and
  each entry has to carry the publisher's address, or the figure cannot be checked.
*/
import { readFileSync, globSync } from "node:fs";

const OWN = /^https?:\/\/(www\.)?datanepal\.org(\/|$)/;
const failures = new Map();
const fail = (what, where) => failures.set(what, failures.get(what) ?? where);

const pages = globSync("out/**/*.html");
let outside = 0;
for (const file of pages) {
  for (const [tag] of readFileSync(file, "utf8").matchAll(/<a\s[^>]*>/g)) {
    const href = /\shref="([^"]*)"/.exec(tag)?.[1] ?? "";
    if (!/^(https?:)?\/\//.test(href) || OWN.test(href)) continue;
    outside++;
    if (!/\starget="_blank"/.test(tag) || !/\srel="[^"]*noopener/.test(tag))
      fail(href, file);
  }
}

const directory = readFileSync("out/datasets/index.html", "utf8");
const entries = new Map(
  directory
    .split(/<li id="/)
    .slice(1)
    .map((entry) => [entry.slice(0, entry.indexOf('"')), entry]),
);
for (const [id, entry] of entries)
  if (!/<a href="https?:[^>]*>Visit original source/.test(entry))
    fail(`the entry for ${id} has no link to the publisher`, "out/datasets/index.html");
const lands = (id, file) => {
  if (!entries.has(id) && !directory.includes(`id="${id}"`))
    fail(`/datasets/#${id} is not on the Sources page`, file);
};
for (const file of pages)
  for (const [, id] of readFileSync(file, "utf8").matchAll(
    /href="\/datasets\/#([^"]+)"/g,
  ))
    lands(id, file);
for (const file of globSync("{components,lib}/**/*.{ts,tsx}"))
  for (const [, id] of readFileSync(file, "utf8").matchAll(
    /\bdataset[:=] ?"([a-z0-9-]+)"/g,
  ))
    lands(id, file);

for (const file of globSync("{app,components,datasets}/**/*.tsx")) {
  if (file.endsWith("kit/OutLink.tsx")) continue;
  const source = readFileSync(file, "utf8");
  for (const [tag] of source.matchAll(
    /<a\s[^<]*?href=("https?:[^"]*"|\{[^}]*(\.url\b|Url\()[^}]*\})/g,
  ))
    fail(tag.replace(/\s+/g, " "), file);
}

if (outside === 0) {
  console.error(
    "check-links: no outside links found under out/ -- run next build first",
  );
  process.exit(1);
}
if (failures.size) {
  console.error(
    "check-links: write outside links with OutLink and sources with SourceLink:",
  );
  for (const [what, where] of failures) console.error(`  ${what}\n    in ${where}`);
  process.exit(1);
}
console.log(
  `check-links: ${outside} outside links on ${pages.length} pages all open in a new tab; ${entries.size} sources, each with its publisher's address`,
);
