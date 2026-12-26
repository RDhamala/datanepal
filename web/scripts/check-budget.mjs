#!/usr/bin/env node
/*
  The page-weight budget (UI improvement plan P8).

  The pilot brief put the homepage at about 590 KB on a phone, and the maps
  that P2 and P6 brought to topic hubs and every district map each add
  markup and client code to pages that already carry the most. Nothing
  stopped that growth from compounding one reasonable PR at a time, which is
  how a static site with no runtime data ends up slow on the 3G connections
  much of Nepal still has.

  So this measures what each page type makes a browser download before it
  can draw -- the HTML, every script it loads, its stylesheets and the fonts
  it preloads -- gzipped, as a static host serves them, and fails when a page
  type goes over its budget. Scripts marked nomodule are skipped: only
  browsers too old to run the site fetch them. Images are not counted; the
  site has almost none.

  The budgets are the size of each page when the budget was set, plus about
  15% headroom (see BUDGETS). Raising one is allowed, and is a decision to
  write down in the commit that does it, with the reason. That is the point:
  growth should be chosen, not noticed.

  Run after `next build`: `npm run budget`.
*/

import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const KB = 1024;

/*
  One representative of each template, in KB gzipped. Set on 2026-12-21 from
  a build of main with the five UI pull requests then open (#87, #88, #89,
  #91, #92) merged in, so they land inside the budget they were measured
  against. Each budget is that measurement plus ~15%, rounded up to 5 KB.

  Not counted: the pages Next.js prefetches for links in view. On the
  homepage that was another ~240 KB on a phone (literacy, population, five
  topic hubs and the index), which is most of the gap between these figures
  and the ~590 KB the pilot brief measured. It is a separate decision, and
  this check does not make it.
*/
const BUDGETS = {
  // Use the homepage ceiling for the two new interactive readers.
  "/compare/": 380,
  "/datasets/": 380,
  "/rankings/": 300,
  "/": 380, //                                measured 327.8
  "/np/": 480, //                             measured 419.5
  "/np/bagmati/": 480, //                     measured 413.1
  "/np/bagmati/kathmandu/": 480, //           measured 423.8
  "/np/karnali/humla/simkot/": 465, //        measured 402.1
  "/topics/infrastructure/": 385, //          measured 334.0
  "/indicators/": 365, //                     measured 316.7
  "/indicators/households-by-lighting/": 410, // measured 355.5
};

/*
  JavaScript gets a ceiling of its own, because it costs
  more than its bytes: a phone has to parse and run it before the maps and
  tabs respond, and on a low-end Android that is most of the wait. Every page
  shares a framework core of about 120 KB, so this is mostly a limit on what
  one template's own client code may add. Measured at 135-155 KB.
*/
const JS_BUDGET = 180;

/*
  Place pages carry the map reader and the full profile. Until 2026-12-24 the
  reader was fetched after the page had started, so this file never counted it,
  nor the 243 KB of figures and outlines for all 753 local governments that came
  with it: Simkot passed at under 395 KB and downloaded 845. The reader is now in
  the page and brings only its own district, 482 KB in all. The ceilings went up
  because more of the page is counted, not because the page grew.
*/
const PLACE_JS_BUDGET = 220;
const jsBudget = (page) => (page.startsWith("/np/") ? PLACE_JS_BUDGET : JS_BUDGET);

const gz = new Map();
function gzipped(file) {
  if (!gz.has(file)) gz.set(file, gzipSync(fs.readFileSync(file), { level: 9 }).length);
  return gz.get(file);
}

function measure(page) {
  const htmlFile = path.join(OUT, page, "index.html");
  if (!fs.existsSync(htmlFile))
    throw new Error(`${page}: no ${htmlFile}; run next build`);
  const html = fs.readFileSync(htmlFile, "utf8");
  const assets = { js: new Set(), css: new Set(), font: new Set() };
  for (const tag of html.match(/<script\b[^>]*>/g) ?? []) {
    const src = tag.match(/\bsrc="([^"]+)"/)?.[1];
    if (src && !/\bnoModule\b|\bnomodule\b/.test(tag)) assets.js.add(src);
  }
  for (const tag of html.match(/<link\b[^>]*>/g) ?? []) {
    const href = tag.match(/\bhref="([^"]+)"/)?.[1];
    if (!href) continue;
    if (/rel="stylesheet"/.test(tag)) assets.css.add(href);
    else if (/rel="preload"/.test(tag) && /as="font"/.test(tag)) assets.font.add(href);
    else if (/rel="preload"/.test(tag) && /as="script"/.test(tag)) assets.js.add(href);
  }
  const sum = (set) =>
    [...set].reduce(
      (total, href) =>
        total + gzipped(path.join(OUT, decodeURIComponent(href.split("?")[0]))),
      0,
    );
  const row = {
    html: gzipped(htmlFile),
    js: sum(assets.js),
    css: sum(assets.css),
    font: sum(assets.font),
  };
  row.total = row.html + row.js + row.css + row.font;
  return row;
}

const kb = (n) => (n / KB).toFixed(1).padStart(6);
let over = 0;
console.log(`JavaScript budget: ${JS_BUDGET} KB, ${PLACE_JS_BUDGET} KB on place pages`);
console.log("page".padEnd(38) + "  html     js    css   font  total  budget");
for (const [page, budget] of Object.entries(BUDGETS)) {
  const r = measure(page);
  const fail = r.total > budget * KB || r.js > jsBudget(page) * KB;
  if (fail) over++;
  console.log(
    `${page.padEnd(38)}${kb(r.html)} ${kb(r.js)} ${kb(r.css)} ${kb(r.font)} ${kb(r.total)}  ${String(budget).padStart(6)}${fail ? "  OVER" : ""}`,
  );
}

if (over) {
  console.error(
    `check-budget FAILED -- ${over} page type(s) over budget (KB gzipped). Make the page lighter, or raise its budget in scripts/check-budget.mjs and say why in the commit.`,
  );
  process.exit(1);
}
console.log("check-budget ok -- every page type within its budget (KB gzipped)");
