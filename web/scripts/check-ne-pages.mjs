/**
 * The Nepali edition, checked page by page (ADR-0012).
 *
 * The same rule as check-place-pages: exactly 753 local governments, not "at
 * least some", because a partial geography load is the failure this platform
 * is most exposed to, and a second tree is a second chance to have one.
 *
 * And the rule the edition exists to keep: nothing on a Nepali page switches
 * language mid-sentence. Every run of Latin letters must sit inside an element
 * marked lang="en" -- a dataset title with no Nepali form, a name with no
 * name_ne, the P-code -- or be one of the few tokens that are the same in
 * both scripts. An English string that slipped past the dictionary fails here,
 * on the page where a reader would have met it.
 *
 * While the edition is a preview it must also be invisible: noindex on every
 * page, and no link to it from the English site.
 */
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "out");
const NE = path.join(OUT, "ne", "np");
const EXPECTED = { country: 1, provinces: 7, districts: 77, local: 753 };

/** Latin tokens that read the same on a Nepali page. */
// Codes and symbols that read the same in either edition: P-codes, file
// formats, licence and agency acronyms, currency, chemical and unit symbols,
// and "PM" in PM२.५, the particulate's own name.
const NEUTRAL = /\b(NP\d+|CSV|MIT|OCHA|PM)\b|US\$|CO₂e|µg\/m³/g;
const LATIN_WORD = /[A-Za-z]{2,}/;

const failures = [];
const fail = (page, msg) => failures.push(`${page}: ${msg}`);

/* Text nodes with Latin words, outside script/style, not under lang="en". */
const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
function strayLatin(html) {
  const token =
    /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>])*?)(\/?)>|([^<]+)/g;
  const langs = [];
  let skipped = 0;
  const found = [];
  for (const m of html.replace(/<!DOCTYPE[^>]*>/i, "").matchAll(token)) {
    const [raw, name, attrs = "", selfClose, text] = m;
    if (text !== undefined) {
      if (skipped) continue;
      const bare = text.replace(/&[a-z]+;|&#\d+;/g, " ").replace(NEUTRAL, "");
      if (LATIN_WORD.test(bare) && langs[langs.length - 1] !== "en")
        found.push(text.trim());
      continue;
    }
    const tag = name.toLowerCase();
    if (raw.startsWith("</")) {
      if (["script", "style", "title"].includes(tag)) skipped--;
      langs.pop();
      continue;
    }
    if (["script", "style", "title"].includes(tag)) skipped++;
    if (VOID.has(tag) || selfClose) continue;
    const lang = /\blang="([^"]*)"/.exec(attrs);
    langs.push(lang ? lang[1] : langs[langs.length - 1]);
  }
  return found;
}

const counts = { country: 0, provinces: 0, districts: 0, local: 0 };
const strays = new Map();

for (const file of globSync(path.join(NE, "**", "index.html"))) {
  const rel = path.relative(OUT, path.dirname(file)).split(path.sep).join("/");
  const depth = rel.split("/").length - 2; // ne/np = 0
  counts[["country", "provinces", "districts", "local"][depth]]++;
  const html = readFileSync(file, "utf8");

  if (!/<html lang="ne"/.test(html)) fail(rel, 'no <html lang="ne">');
  if (!/<meta name="robots" content="noindex, nofollow"/.test(html)) {
    fail(rel, "not noindex, but the edition is an unreviewed preview");
  }
  const body = html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<template[\s\S]*?<\/template>/g, "");
  if (!/<h1[^>]*>[^<]+<\/h1>/.test(body)) fail(rel, "no h1");
  for (const bad of ["undefined", "NaN", "Infinity", "[object Object]"]) {
    if (body.includes(`>${bad}<`)) fail(rel, `renders "${bad}"`);
  }
  // Province and district names arrive with their own प्रदेश / जिल्ला, so a
  // template that adds the word again writes it twice. Every local page once
  // read "बागमती प्रदेश प्रदेश, धादिङ जिल्ला जिल्लाको".
  const doubled = body.match(/(प्रदेश|जिल्ला)\s+\1/);
  if (doubled) fail(rel, `repeats "${doubled[1]}"`);
  // English pages a Nepali page may link to: its own English pair, and the
  // datasets page, which is where files are offered on either edition. Data
  // files themselves stay off reader pages here as on the English site.
  const pair = "/" + rel.replace(/^ne\//, "") + "/";
  const hrefs = [...body.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)].map((m) => m[1]);
  const files = hrefs.filter((h) => h.startsWith("/data/"));
  if (files.length) fail(rel, `links data files on a reader page: ${files[0]}`);
  const english = hrefs.filter(
    (h) => !/^\/(ne|data)\//.test(h) && h !== pair && h !== "/datasets/",
  );
  if (english.length)
    fail(
      rel,
      `links to English pages: ${[...new Set(english)].slice(0, 3).join(", ")}`,
    );
  for (const topic of ["जनसंख्या र जनसांख्यिकी", "शिक्षा"]) {
    if (!body.includes(topic)) fail(rel, `missing section "${topic}"`);
  }
  const s = strayLatin(body);
  if (s.length) strays.set(rel, s);
}

for (const [k, n] of Object.entries(EXPECTED)) {
  if (counts[k] !== n) fail("ne/np", `${counts[k]} ${k} pages, expected exactly ${n}`);
}
if (strays.size) {
  const total = [...strays.values()].reduce((a, s) => a + s.length, 0);
  const sample = [...new Set([...strays.values()].flat())].slice(0, 12);
  fail(
    "ne/np",
    `${total} English text runs outside lang="en" on ${strays.size} pages: ${sample.map((x) => JSON.stringify(x)).join(", ")}`,
  );
}

/* Preview: the English edition must not lead anyone here yet. */
const leaks = globSync(path.join(OUT, "**", "*.html")).filter(
  (f) =>
    !f.startsWith(path.join(OUT, "ne") + path.sep) &&
    /href="\/ne\//.test(readFileSync(f, "utf8")),
);
if (leaks.length) {
  fail(
    "en",
    `${leaks.length} English pages link to the unreviewed Nepali preview (${path.relative(OUT, leaks[0])})`,
  );
}

if (failures.length) {
  console.error(`\ncheck-ne-pages: ${failures.length} failures\n`);
  for (const f of failures.slice(0, 40)) console.error("  " + f);
  process.exit(1);
}
console.log(
  `check-ne-pages ok — Nepali preview: Nepal, ${counts.provinces} provinces, ${counts.districts} districts, ${counts.local} local governments, all noindex, no stray English`,
);
