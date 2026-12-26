/**
 * Verify the index routes keep their two promises.
 *
 * **Their content is in the HTML.** For one commit /indicators/ shipped with
 * every indicator in the RSC payload and none in the document: a client
 * component using useSearchParams inside a Suspense boundary writes the
 * fallback to the file in a static export, so a crawler and a reader with
 * JavaScript off both got an Indicators page with no indicators. Typecheck,
 * lint, 119 tests, the place-page checker and a browser all passed it, because
 * every one of them either runs JavaScript or does not look at these routes.
 * This is the check that would have caught it.
 *
 * **Their rows stay compact.** /indicators/ was 6,686px on a desktop because
 * each of 36 rows carried its definition as a paragraph -- 185px a row. It was
 * collapsed behind one <details> per topic to hide that, which bounded the
 * height and also meant the page's first impression was ten grey lids and no
 * data. The list is open again and the rows are compact instead, so the budget
 * has to be asserted on the thing that actually drives height: how much each
 * row carries. A definition paragraph creeping back in would restore the
 * original page without anything else looking wrong.
 *
 * Runs as postbuild, so a regression fails the build rather than reaching the
 * CDN.
 */

import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "out");

/** Rendered markup only: no RSC payload, no inline scripts, no comments. */
function render(route) {
  const file = path.join(OUT, route, "index.html");
  if (!fs.existsSync(file)) return null;
  return fs
    .readFileSync(file, "utf8")
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<template[\s\S]*?<\/template>/g, "")
    .replace(/<!-- -->/g, "");
}

const failures = [];
const fail = (route, msg) => failures.push(`/${route}/: ${msg}`);

function checkDistrictMap(route, html) {
  const map = html.match(/<svg\b[^>]*role="group"[^>]*>[\s\S]*?<\/svg>/)?.[0] ?? "";
  const districts = new Set(
    [...map.matchAll(/href="(\/np\/[^"/]+\/[^"/]+\/)"/g)].map((m) => m[1]),
  );
  if (districts.size !== 77) fail(route, `map links to ${districts.size} of 77 districts`);
  // The full cartographic layer, which wider screens show before the map is
  // measured. Phone-sized layers sit beside it with fewer names by design.
  const full =
    map.match(/<g\b[^>]*data-tier="full"[^>]*>[\s\S]*?<\/g><\/g>/)?.[0] ?? "";
  const labels = (full.match(/<text\b/g) ?? []).length;
  if (labels !== 77) fail(route, `map renders ${labels} of 77 district labels`);
  // The homepage lists them under its place search, /places/ in a dropdown.
  const listed = html.match(/<dialog[^>]*aria-label="Change place"[^>]*>([\s\S]*?)<\/dialog>/)?.[1] ?? "";
  const picker = html.match(/<select[^>]*aria-label="Find a district on the map"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? "";
  const choices = listed
    ? (listed.match(/<small>District\b/g) ?? []).length
    : new Set([...picker.matchAll(/<option[^>]*value="([^"]+)"/g)].map((m) => m[1])).size;
  if (choices !== 77) fail(route, `place list offers ${choices} of 77 districts`);
}

/* --------------------------------------------------------------- homepage */

const home = render("");
if (!home) {
  fail("", "no homepage");
} else {
  if ((home.match(/role="combobox"/g) ?? []).length !== 1) {
    fail("", "expected one homepage search");
  }
  checkDistrictMap("", home);
  const footer =
    home.match(/<footer\b[^>]*class="site-footer"[^>]*>[\s\S]*?<\/footer>/)?.[0] ?? "";
  const about = render("about") ?? "";
  for (const href of ["/", "/about/", "/about/#pilot", "/datasets/", "#main"]) {
    if (!footer.includes(`href="${href}"`)) fail("", `missing footer link to ${href}`);
  }
  if (!footer.includes("Back to top")) fail("", "missing footer controls");
  for (const href of ["/places/", "/indicators/", "/compare/"]) {
    if (!about.includes(`href="${href}"`)) fail("about", `missing navigation to ${href}`);
  }
  for (const anchor of ["privacy", "corrections"]) {
    if (!about.includes(`id="${anchor}"`)) fail("about", `missing #${anchor}`);
  }
  // The boundary licences require this credit. It is the only one on the site.
  const credit = render("datasets")?.match(/<p id="maps"[\s\S]*?<\/p>/)?.[0] ?? "";
  for (const part of ["UN OCHA", "CC BY-IGO 3.0", "Open Knowledge Nepal", "CC BY 4.0"]) {
    if (!credit.includes(part)) fail("datasets", `map credit does not name ${part}`);
  }
  // A wrong figure can be reported without an account anywhere.
  if (!/id="corrections"[^>]*>(?:<!--.*?-->)?<a href="mailto:/.test(about)) {
    fail("about", "#corrections is not an email link");
  }
}

/* ----------------------------------------------------------- /indicators/ */

const indicators = render("indicators");
if (!indicators) {
  fail("indicators", "no index.html");
} else {
  // Every indicator reachable without running a script. 36 today; the count
  // is read from the page's own stated total so it tracks ingestion.
  const stated = indicators.match(/(\d+) indicators across (\d+) topics/);
  if (!stated) {
    fail("indicators", "does not state its total");
  } else {
    const total = Number(stated[1]);
    const links = new Set(
      [...indicators.matchAll(/href="\/indicators\/([a-z0-9-]+)\/"/g)].map((m) => m[1]),
    );
    for (const slug of links) {
      const route = "indicators/" + slug;
      const profile = render(route);
      if (!profile) {
        fail(route, "indicator page missing");
        continue;
      }
      for (const marker of [
        'class="cf-finding"',
        'class="share-strip"',
        'id="about"',
      ]) {
        if (!profile.includes(marker)) fail(route, "missing " + marker);
      }
      if (/\b(?:NaN|Infinity)\b/.test(profile)) fail(route, "invalid numeric output");
      if (
        profile.includes('class="headline-share"') &&
        !profile.includes('id="categories"')
      ) {
        fail(route, "a census share is missing its category breakdown");
      }
    }
    if (links.size !== total) {
      fail(
        "indicators",
        `states ${total} indicators but ${links.size} are in the rendered HTML`,
      );
    }

    const topics = Number(stated[2]);
    // One hub link per topic section.
    const sections = (indicators.match(/View topic →/g) ?? []).length;
    if (sections !== topics) {
      fail("indicators", `${sections} topic sections for ${topics} topics`);
    }

    /*
      The length budget, as a testable property.

      Rendered text per indicator row is the proxy for row height, and it is
      the quantity that went wrong: definitions averaged ~170 characters a row
      on top of ~90 for the name, unit, coverage, publisher, value and period.
      The compact row runs about 110. 150 leaves room for longer measure names
      and publishers without leaving room for a paragraph.
    */
    const rows = [...indicators.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)]
      .map((m) => m[1])
      .filter((html) => /href="\/indicators\/[a-z0-9-]+\//.test(html))
      .map((html) =>
        html
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      );
    const perRow = rows.length
      ? Math.round(rows.reduce((a, r) => a + r.length, 0) / rows.length)
      : 0;
    const BUDGET = 150;
    if (perRow > BUDGET) {
      fail(
        "indicators",
        `${perRow} rendered characters per indicator row (budget ${BUDGET}) -- rows have grown back`,
      );
    }
  }
}

/* ------------------------------------------------- the other index routes */

/**
 * The rest are checked for the prerender property only.
 *
 * Their lengths are fine and their growth vectors do not exist yet: /places/
 * is 2,929px and /datasets/ holds six datasets. When wards land, /places/
 * becomes a 6,743-row list and needs what /indicators/ now has — this is the
 * check that will say so, because the stated total and the rendered count
 * will still have to agree.
 */
const ROUTES = [
  { route: "places", h1: "Places", mustContain: ["All 77 districts", "By province"] },
  {
    route: "datasets",
    h1: "Sources",
    mustContain: [
      'id="sources"',
      'id="nso-nphc-2021"',
      'id="cbs-nphc-2011-local"',
      'id="reuse"',
      'href="https://censusresults.nsonepal.gov.np/"',
    ],
  },
  {
    route: "compare",
    h1: "Places side by side",
    // The example comparison is prerendered from a small seed, so a reader on
    // 3G sees a result about as soon as the page's text, not after hydration
    // and the whole index: LCP 5.9 s rather than 14.5 s. Searching still needs
    // the full index and JavaScript, so the account for a reader without
    // scripts stays too.
    mustContain: [
      "Compare up to four places",
      "needs JavaScript",
      "Kathmandu",
      "Rautahat",
      "Since 2011",
      'id="cmp-measure"',
      "Latest common periods",
    ],
  },
  {
    route: "rankings",
    h1: "Rank local governments",
    // The first 25 rows are in the HTML; the other 728 follow in a script.
    mustContain: ["Literacy rate", "76.2%", 'class="rankings-list"', "needs JavaScript", "Mother tongue"],
  },
  {
    route: "topics",
    h1: "Topics are part of Indicators",
    mustContain: ["/indicators/"],
  },
];

for (const { route, h1, mustContain } of ROUTES) {
  const html = render(route);
  if (!html) {
    fail(route, "no index.html");
    continue;
  }
  if (!new RegExp(`<h1[^>]*>${h1.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(html)) {
    fail(route, `h1 is not "${h1}"`);
  }
  if (route === "places") {
    // Check the district explorer itself, independently of the province directory.
    const section = html.split('id="districts"')[1]?.split("</section>")[0] ?? "";
    checkDistrictMap(route, section);
    for (const label of ["Population", "Literacy rate", "Households"]) {
      if (!section.includes(`>${label}</button>`)) fail(route, `missing map measure: ${label}`);
    }
  }
  for (const needle of mustContain) {
    if (!html.includes(needle)) fail(route, `rendered HTML is missing "${needle}"`);
  }
}

// The seed is the example's rows, not the index. Bhaktapur is in the index and
// not in the example; finding it anywhere in the page, payload included, means
// all 838 places were inlined into a page every Compare visit downloads.
if (render("compare")?.includes("Bhaktapur")) {
  fail(
    "compare",
    "the whole comparison index is inlined in the page, not just the example",
  );
}

// The topics index must not have become a second indicators index again.
const topicsHtml = render("topics");
if (topicsHtml) {
  if (!/rel="canonical"[^>]*\/indicators\//.test(topicsHtml)) {
    fail("topics", "no canonical pointing at /indicators/");
  }
  const indicatorLinks = [...topicsHtml.matchAll(/href="\/indicators\/[a-z0-9-]+\/"/g)]
    .length;
  if (indicatorLinks > 0) {
    fail("topics", `lists ${indicatorLinks} indicators again instead of redirecting`);
  }
}

// The Cloudflare rule, which is what actually 301s in production.
const redirects = path.join(OUT, "_redirects");
if (!fs.existsSync(redirects)) {
  fail("topics", "_redirects is not in the build output");
} else if (
  !/^\/topics\/ \/indicators\/ 301$/m.test(fs.readFileSync(redirects, "utf8"))
) {
  fail("topics", "_redirects has no /topics/ -> /indicators/ 301");
}

// Check the actual deployment, including files nobody linked.
for (const name of ["data", "strips", "generated", "compare-index.json"]) {
  if (fs.existsSync(path.join(OUT, name))) fail(name, "public data export");
}
const spendingRoute = "indicators/local-government-expenditure";
const spending = render(spendingRoute);
if (!spending?.includes("Actual expenditure") || !/FY 20\d{2}\/\d{2}/.test(spending)) {
  fail(spendingRoute, "expected actual spending with a fiscal year in the static HTML");
}
const catalog = render("datasets");
const manifest = JSON.parse(fs.readFileSync("../publish/dist/manifest.json", "utf8"));
for (const { dataset_id } of manifest.sources) {
  if (!catalog?.includes('id="' + dataset_id + '"'))
    fail("datasets", "missing " + dataset_id);
}
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rel = path.relative(OUT, full);
    if (e.isDirectory()) walk(full);
    else if (/\.(csv|parquet|xlsx?|duckdb|zip)(\.gz)?$/i.test(e.name)) {
      fail(rel, "published a data file");
    } else if (e.name.endsWith(".html")) {
      const html = fs
        .readFileSync(full, "utf8")
        .replace(/<script[\s\S]*?<\/script>/g, "");
      if (
        /href="(?:\/data\/|data:text\/csv|[^"]*\.(?:csv|parquet)\b)|<a\b[^>]*\sdownload[\s=>]|Download CSV|Get data|#export-/i.test(
          html,
        )
      ) {
        fail(rel, "has a download link or control");
      }
    }
  }
})(OUT);

/* ------------------------------------------------------------------ report */

if (failures.length) {
  console.error(`\ncheck-index-pages: ${failures.length} failures\n`);
  for (const f of failures) console.error("  " + f);
  console.error("");
  process.exit(1);
}

console.log(
  "check-index-pages ok — indicators, places, datasets, compare, topics; source catalogue without data exports",
);
