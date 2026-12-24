/**
 * Verify every built place page, not a sample of them.
 *
 * The component system was proved on three pages and then applied to 84. A
 * template that is right for Bagmati and Dhading is not thereby right for
 * Manang with four local governments, Sarlahi with twenty, or Sudur Paschim
 * with the longest Nepali name in the country -- and nobody is going to open
 * 84 pages in a browser before every release.
 *
 * So the invariants that the proof pages established are asserted against the
 * built HTML of all of them. This is deliberately a check on the *output*
 * rather than on the components: it is the only place where "did this actually
 * render" can be answered, and it runs as `postbuild` so a regression fails
 * the build rather than reaching the CDN.
 *
 * Script tags are stripped before matching. Next serialises its RSC payload
 * into the document, so a naive grep for "undefined" finds `"$undefined"`
 * fifty times on a perfectly healthy page.
 */

import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "out", "np");

const EXPECTED = { provinces: 7, districts: 77, localGovernments: 753 };

/** The census measures every place overview draws, as `data-measure`. */
const MEASURES = ["literacy", "work", "farm", "abroad", "disability", "property",
  "internet", "water", "lighting", "toilet", "wood"];

/** As rendered in the eyebrow, from TYPE_LABEL in the local-government page. */
const TYPE_LABELS = [
  "Municipality",
  "Rural Municipality",
  "Metropolitan City",
  "Sub-Metropolitan City",
];

/** Rendered markup only: no RSC payload, no inline scripts. */
function render(file) {
  return (
    fs
      .readFileSync(file, "utf8")
      .replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<template[\s\S]*?<\/template>/g, "")
      // React separates adjacent interpolations with an empty comment, so
      // "made up of <!-- -->13<!-- --> districts" is one sentence to a reader
      // and three fragments to a regex.
      .replace(/<!-- -->/g, "")
  );
}

const failures = [];
const fail = (page, msg) => failures.push(`${page}: ${msg}`);

/**
 * Every place page that was built, as "np/bagmati/dhading/".
 *
 * A place link is checked against this set rather than trusted. House
 * constituencies and protected areas name a district as their parent, and the
 * child and peer lists once took everything under a district: every district
 * and local page linked to constituencies such as /np/bagmati/dhading/dhading-1/
 * that have no page, 183 targets in all, and no check here looked at a link.
 */
const BUILT = new Set();
(function walk(dir, rel) {
  if (fs.existsSync(path.join(dir, "index.html"))) BUILT.add(rel);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) walk(path.join(dir, e.name), `${rel}${e.name}/`);
  }
})(OUT, "np/");

function checkPlaceLinks(page, html) {
  const dead = new Set();
  for (const [, href] of html.matchAll(/href="\/(np\/[^"#?]*)"/g)) {
    if (!BUILT.has(href)) dead.add(href);
  }
  if (dead.size) {
    fail(page, `${dead.size} place links with no page, e.g. /${[...dead][0]}`);
  }
}

/*
  Every place has a link preview picture of its own. A page that lost it falls
  back to the general one and looks fine on the site, so only someone sharing
  the link would ever see it.
*/
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
// WhatsApp leaves out a picture much larger than this.
const PICTURE_MAX = 300_000;
function checkPicture(page, html) {
  const url = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  const expected = `/share/${page.replace(/\/$/, "")}.jpg`;
  if (!url || new URL(url).pathname !== expected)
    return fail(page, `link preview is ${url}, expected ${expected}`);
  const file = path.join(OUT, "..", expected);
  if (!fs.existsSync(file)) return fail(page, `no picture at ${expected}`);
  const picture = fs.readFileSync(file);
  if (!picture.subarray(0, 3).equals(JPEG)) fail(page, `${expected} is not a JPEG`);
  if (picture.length > PICTURE_MAX)
    fail(page, `${expected} is ${picture.length} bytes, over ${PICTURE_MAX}`);
}

function checkCommon(
  page,
  html,
  { name, requireBenchmark = true, province = false, localProfile = false, districtSize },
) {
  checkPicture(page, html);
  if (!new RegExp(`<h1[^>]*>${name}`).test(html)) {
    fail(page, `h1 does not open with "${name}"`);
  }

  // The identity chip. A P-code rendered as bare text was the old treatment.
  // Nepal's P-code is "NP" with no digits at all -- the code is positional and
  // the country is the empty prefix, so the digit count is the level.
  if (!/class="[^"]*font-mono[^"]*"[^>]*>NP\d*</.test(html)) {
    fail(page, "P-code chip missing");
  }

  // Headline metrics with their reference periods and status. A figure
  // without one is the mixed-period hazard this platform is most exposed to,
  // and a projection that does not say so is a census count by omission.
  const periods = html.match(/>20\d\d (census|projection)[^<]*</g) ?? [];
  if (periods.length < 2)
    fail(page, `only ${periods.length} figures state their period`);

  // The two census topics every place has. Rendered as sections, not rows.
  for (const topic of ["Population &amp; Demographics", "Education"]) {
    if (!html.includes(topic)) fail(page, `missing section "${topic}"`);
  }

  // Comparative context. Without it a place page is a record, not a profile.
  // Nepal is the exception and must stay one: it has no ancestor, and a
  // national figure compared against itself would be a fabrication.
  const hasBenchmark =
    /above the national figure|below the national figure|matches the national figure/i.test(
      html,
    );
  if (localProfile) {
    const overview = html.split('id="profile-metrics"')[1]?.split('id="local-list"')[0] ?? "";
    const benchmarks = [...overview.matchAll(/class="lp-bench"><span>([^<]+) <\/span>(\d+\.\d)%</g)];
    if (benchmarks.length !== MEASURES.length || benchmarks.some((m) => Number(m[2]) > 100))
      fail(page, "expected eleven labelled percentage benchmarks");
    const district = page.split("/").length === 3;
    const ranks = [...overview.matchAll(/class="lp-rank">Rank (\d+) of (\d+)</g)];
    const peerCount = district ? EXPECTED.districts : districtSize;
    if (ranks.length !== MEASURES.length || ranks.some((m) =>
      Number(m[2]) !== peerCount || Number(m[1]) < 1 || Number(m[1]) > peerCount))
      fail(page, "wrong rank or comparison group");
    if (benchmarks.some((m) => (m[1] === "Nepal") !== district))
      fail(page, "expected Nepal for districts and the district for local governments");
    for (const key of MEASURES)
      if (!overview.includes('data-measure="' + key + '"')) fail(page, "missing overview measure " + key);
    if (!html.includes('aria-label="Profile views"') || !html.includes('Indicators<small>29</small>'))
      fail(page, "missing profile navigation or indicator count");
    if (overview.includes('aria-label="Indicator topics"'))
      fail(page, "topic filters should only appear in Indicators");
    if (!html.includes('class="lp-reference"') ||
        !html.includes('class="lp-views"'))
      fail(page, "missing place context or primary views");
    if (!html.includes('id="local-list"') || !html.includes('class="place-content lp-panels"'))
      fail(page, "missing local rankings or chart panels");
    const places = html.split('<section id="places"')[1]?.split("</section>")[0];
    if (!places?.includes('aria-label="Local governments ranked by Population"') ||
        !/<a [^>]*class="rank-link/.test(places) || !places.includes("2021 census"))
      fail(page, "missing census ranking with links to local governments");
    if (html.includes('class="lp-full"') || html.includes('aria-label="Sections"'))
      fail(page, "duplicate profile navigation");
    if (!html.includes('class="lp-return"') || !html.includes('href="#sources"'))
      fail(page, "missing profile return or sources link");
  } else {
    const overview = html.split('id="profile-metrics"')[1]?.split('class="place-content lp-panels"')[0] ?? "";
    if (!html.includes('aria-label="Profile views"') ||
        (overview.match(/class="lp-card" data-measure=/g) ?? []).length !== MEASURES.length)
      fail(page, "missing profile views or census measures");
    if (province) {
      const ranks = [...overview.matchAll(/class="lp-rank">Rank (\d+) of (\d+)/g)];
      if (ranks.length !== MEASURES.length || ranks.some((m) => Number(m[2]) !== EXPECTED.provinces ||
          Number(m[1]) < 1 || Number(m[1]) > EXPECTED.provinces))
        fail(page, "wrong province ranking");
      if ((overview.match(/class="lp-bench"><span>Nepal <\/span>\d+\.\d%/g) ?? []).length !== MEASURES.length)
        fail(page, "expected eleven national benchmarks");
    } else if (/class="lp-(bench|rank)"/.test(overview)) {
      fail(page, "Nepal must not rank or benchmark itself");
    }
  }
  if (!requireBenchmark && hasBenchmark) {
    fail(page, "benchmarks itself against the national figure");
  }

  if (!html.includes("All indicators and their coverage")) fail(page, "coverage link missing");
  for (const label of ["Household size", "Amenities and assets owned", "Where they are", "Why they left"]) {
    if (!html.includes(label)) fail(page, "missing census chart " + label);
  }
  if (/Not yet covered/i.test(html)) fail(page, 'renders a "Not yet covered" section');

  // Age and sex is sub-structure of Population, never a peer of Education.
  if (/<h2[^>]*>Age and sex/.test(html)) {
    fail(page, "Age and sex is an h2; it belongs inside Population as an h3");
  }
  if (!/<h3[^>]*>\s*Age and sex structure/.test(html)) {
    fail(page, "Age and sex structure missing");
  }

  // A label inked with the surface colour is invisible wherever it overhangs
  // its shape, which is most of the long ones. One ink, one halo.
  const surfaceInk = html.match(/<text[^>]*fill="var\(--color-surface\)"/g) ?? [];
  if (surfaceInk.length) {
    fail(page, `${surfaceInk.length} map labels inked with the surface colour`);
  }

  // Every map label carries a halo, or it is legible only by luck.
  const labels = html.match(/<text[^>]*class="font-medium"[^>]*>/g) ?? [];
  const haloed = labels.filter((t) => t.includes('stroke="var(--color-surface)"'));
  if (labels.length && haloed.length !== labels.length) {
    fail(
      page,
      `${labels.length - haloed.length} of ${labels.length} map labels have no halo`,
    );
  }

  checkPlaceLinks(page, html);

  // Values that leaked a formatting failure.
  for (const bad of ["undefined", "NaN", "Infinity", "[object Object]"]) {
    if (html.includes(`>${bad}<`)) fail(page, `renders "${bad}"`);
  }

  // A topic must have a name, an at-a-glance fact, and a direct link. Every
  // topic but Sources shows its first chart open: six closed topics read as a
  // list of sentences and no data.
  const topics = ["population", "education", "households", "work", "abroad", "health", "poverty", "disasters", "budget", "sources"];
  if (province) topics.push("economy");
  if (districtSize) topics.push("wards");
  // Rainfall stops at districts; a local page must not carry its district's.
  if (districtSize === undefined) topics.push("rainfall");
  else if (html.includes('<section id="rainfall"')) fail(page, "rainfall on a local page");
  for (const id of topics) {
    // Local profiles link straight to the dataset list, with no second disclosure.
    if (localProfile && id === "sources") {
      const panel = html.split('<section id="sources"')[1]?.split("</section>")[0];
      if (!panel?.includes('href="/datasets/#') || panel.includes("<details"))
        fail(page, "sources must link directly to datasets");
      continue;
    }
    const at = html.indexOf(`<section id="${id}" class="profile-topic"`);
    if (at < 0 || !html.includes(`href="#${id}"`)) {
      fail(page, `missing topic or link: ${id}`);
      continue;
    }
    const topic = html.slice(at, html.indexOf("</section>", at));
    if (!/<div class="profile-head"><h2[^>]*>[^<]+<\/h2><p>[^<]+<\/p><\/div>/.test(topic)) fail(page, `incomplete topic heading: ${id}`);
    const lead = topic.indexOf('class="profile-lead"');
    const more = topic.indexOf('class="profile-more"');
    const visible = topic.slice(0, more < 0 ? topic.length : more);
    if (id === "sources") {
      if (more < 0) fail(page, "sources disclosure missing");
    } else if (lead < 0 || !/<(?:figure|svg)\b|role="img"/.test(visible.slice(lead))) {
      fail(page, `topic shows no chart before "More": ${id}`);
    }
  }
  if (!html.includes("Household members living abroad, by sex")) fail(page, "missing household members abroad");
  if ((html.match(/class="place-facts"/g) ?? []).length !== 1) fail(page, "expected one overview");
  for (const [, body] of html.matchAll(/<summary class="profile-summary">([\s\S]*?)<\/summary>/g)) {
    if (!/^(More on [A-Z][^<]+|Show sources and coverage|Show the other \d+ foods)$/.test(body.trim())) fail(page, `unrecognised topic disclosure "${body}"`);
  }
  // One disclosure vocabulary. Five labels for the same control was the defect.
  // "Change place" and "About this place" are the place header's two: the
  // phone's switcher and the P-code with the plain description behind it.
  const summaries = [...html.matchAll(/<summary(?! class="profile-summary")[^>]*>([\s\S]*?)<\/summary>/g)].map(
    (m) => m[1].replace(/<[^>]*>/g, "").trim(),
  );
  for (const s of summaries) {
    if (
      !/^(Counts, definitions and source|Exact amounts and sources|View all \d+ [a-z ]+|View the numbers|What these measure|About this data\s*›?|Change place\s*›?|About this place\s*›?|\d+ more)$/.test(
        s,
      )
    ) {
      fail(page, `unrecognised disclosure label "${s}"`);
    }
  }
}

/* ---------------------------------------------------------------- country */

const countryFile = path.join(OUT, "index.html");
if (!fs.existsSync(countryFile)) {
  fail("np/", "no index.html — Nepal has no place page");
} else {
  const html = render(countryFile);
  checkCommon("np/", html, {
    name: "Nepal",
    requireBenchmark: false,
  });

  if (
    !/A federal democratic republic of 7 provinces, 77 districts and 753 local governments/.test(
      html,
    )
  ) {
    fail("np/", "locator sentence missing or malformed");
  }
  if (!/lang="ne"/.test(html)) fail("np/", "Nepali name missing");
  if (!html.includes("Provinces by population"))
    fail("np/", "province map/ranking missing");

  // The only page with every topic, and the only one where Elections can be
  // shown at all -- all three of its indicators are distribution-only, so a
  // profile built from scalars drops the topic entirely.
  for (const topic of ["Economy", "Health", "Elections", "Government &amp; Budgets"]) {
    if (!html.includes(topic)) fail("np/", `missing topic section "${topic}"`);
  }
  if (!/seats won by each party/i.test(html)) {
    fail("np/", "Elections section does not explain that it has no total");
  }

  // Coverage the other way up: which measures go deeper, not which stop here.
  if (html.includes("are published for Nepal as a whole")) {
    fail("np/", "coverage note is phrased for a sub-national page");
  }
}

/* ------------------------------------------------------------- provinces */

const provinceDirs = fs
  .readdirSync(OUT, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

if (provinceDirs.length !== EXPECTED.provinces) {
  fail(
    "np/",
    `${provinceDirs.length} province directories, expected ${EXPECTED.provinces}`,
  );
}

function checkChildLinks(page, html, children) {
  const nav = html.split('id="subplaces"')[1]?.split("</nav>")[0] ?? "";
  for (const child of children) {
    if (!nav.includes(`href="/${page}/${child}/"`))
      fail(page, `missing direct link to ${child}`);
  }
}

if (fs.existsSync(countryFile)) checkChildLinks("np", render(countryFile), provinceDirs);

let districtCount = 0;
let localCount = 0;

for (const prov of provinceDirs) {
  const page = `np/${prov}`;
  const file = path.join(OUT, prov, "index.html");
  if (!fs.existsSync(file)) {
    fail(page, "no index.html");
    continue;
  }
  const html = render(file);
  const name = (html.match(/<h1[^>]*>([^<]+)</) ?? [])[1] ?? "";

  checkCommon(page, html, { name: name.replace(/ Province$/, ""), province: true });

  if (!/<h1[^>]*>[^<]+ Province</.test(html)) fail(page, 'h1 does not end "Province"');
  if (!/One of Nepal.s seven provinces, made up of \d+ districts/.test(html)) {
    fail(page, "locator sentence missing");
  }
  // Every province publishes a Nepali name; a district publishes none, and
  // the difference is the no-transliteration rule, not an oversight.
  if (!/lang="ne"/.test(html)) fail(page, "Nepali name missing");
  if (!html.includes("Districts by population"))
    fail(page, "district map/ranking missing");

  const districts = fs
    .readdirSync(path.join(OUT, prov), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  checkChildLinks(page, html, districts);
  for (const dist of districts) {
    const dPage = `np/${prov}/${dist}`;
    const dFile = path.join(OUT, prov, dist, "index.html");
    if (!fs.existsSync(dFile)) {
      fail(dPage, "no index.html");
      continue;
    }
    districtCount++;
    const dHtml = render(dFile);
    const dName = ((dHtml.match(/<h1[^>]*>([^<]+)</) ?? [])[1] ?? "").replace(
      / District$/,
      "",
    );

    checkCommon(dPage, dHtml, { name: dName, localProfile: true });

    if (!/<h1[^>]*>[^<]+ District</.test(dHtml))
      fail(dPage, 'h1 does not end "District"');
    if (
      !/A district of [^<.]+ Province, made up of \d+ local governments/.test(dHtml)
    ) {
      fail(dPage, "locator sentence missing or malformed");
    }
    if (!dHtml.includes("Local governments"))
      fail(dPage, "local-government section missing");

    /* ---------------------------------------------------- local governments */

    const locals = fs
      .readdirSync(path.join(OUT, prov, dist), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    const list = dHtml.split('id="local-list"')[1] ?? "";
    for (const local of locals) {
      if (!list.includes(`href="/${dPage}/${local}/`))
        fail(dPage, `missing direct link to ${local}`);
      const lPage = `np/${prov}/${dist}/${local}`;
      const lFile = path.join(OUT, prov, dist, local, "index.html");
      if (!fs.existsSync(lFile)) {
        fail(lPage, "no index.html");
        continue;
      }
      localCount++;
      const lHtml = render(lFile);
      const lName = (lHtml.match(/<h1[^>]*>([^<]+)</) ?? [])[1] ?? "";

      checkCommon(lPage, lHtml, { name: lName, localProfile: true, districtSize: locals.length });

      // The eyebrow carries the legal type. A municipality and a rural
      // municipality are different kinds of thing, and the ranking this page
      // quotes is against its own type.
      // The four legal types, exactly as the page writes them. Title case on
      // the multi-word ones is the product's choice, not an accident -- the
      // eyebrow is uppercased by CSS and the locator sentence lowercases it,
      // so this is the only place the cased form is visible to a check.
      if (!new RegExp(`(${TYPE_LABELS.join("|")}) · [^<]+ District`).test(lHtml)) {
        fail(lPage, "type/district eyebrow missing or unrecognised");
      }

      const locator = lHtml.match(
        /A (municipality|rural municipality|metropolitan city|sub-metropolitan city) in [^<.]+ District, [^<.]+ Province, one of (\d+) local governments there/,
      );
      if (!locator) {
        fail(lPage, "locator sentence missing or malformed");
      } else if (Number(locator[2]) !== locals.length) {
        // Counted against the pages built for this district, not against
        // anything the page itself computed.
        fail(
          lPage,
          `says one of ${locator[2]} local governments; ${dist} has ${locals.length}`,
        );
      }

      // The locator map and the sibling ranking beside it. At this level the
      // comparison is the page: 58,828 means nothing without its neighbours.
      if (!/<h2[^>]*>Local governments in [^<]+ District/.test(lHtml)) fail(lPage, "locator section missing");

      // 22 local-government names are shared across districts, which is why
      // URLs are hierarchical. The breadcrumb has to carry both parents, or
      // the four places called Madi are indistinguishable from each other.
      if (!new RegExp(`href="/np/${prov}/"`).test(lHtml)) {
        fail(lPage, "breadcrumb missing the province link");
      }
      if (!new RegExp(`href="/np/${prov}/${dist}/"`).test(lHtml)) {
        fail(lPage, "breadcrumb missing the district link");
      }
    }
  }
}

if (localCount !== EXPECTED.localGovernments) {
  fail(
    "np/",
    `${localCount} local-government pages, expected ${EXPECTED.localGovernments}`,
  );
}

if (districtCount !== EXPECTED.districts) {
  fail("np/", `${districtCount} district pages, expected ${EXPECTED.districts}`);
}

/* ------------------------------------------------------------------ report */

const checked = 1 + provinceDirs.length + districtCount + localCount;
if (failures.length) {
  console.error(
    `\ncheck-place-pages: ${failures.length} failures across ${checked} pages\n`,
  );
  for (const f of failures.slice(0, 40)) console.error("  " + f);
  if (failures.length > 40) console.error(`  … and ${failures.length - 40} more`);
  console.error("");
  process.exit(1);
}

console.log(
  `check-place-pages ok — Nepal, ${provinceDirs.length} provinces, ` +
    `${districtCount} districts, ${localCount} local governments`,
);
