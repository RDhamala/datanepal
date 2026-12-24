/**
 * Check that the built pages' links and controls are big enough to hit.
 *
 * WCAG 2.2 SC 2.5.8 (Target Size, Minimum, level AA): a target is at least
 * 24 x 24 CSS px, unless a 24 px circle on its centre meets no other target
 * (the spacing exception) or it sits inside a sentence (the inline exception).
 * The 21 December 2026 review found 44 smaller targets on /np/ alone -- source
 * links 16 px tall, "About this data" 21 px, province and table links 20 px --
 * which pass every lint rule because size is a property of layout, not markup.
 *
 * So this measures layout: it serves out/, opens a representative page of each
 * template in a local headless Chrome at a phone and a laptop width, and asks
 * the rendered page. It needs no npm dependency -- Chrome is driven over the
 * DevTools protocol with Node's own WebSocket -- and no network: it finds a
 * Chrome already installed (CHROME_PATH, the macOS app, or google-chrome /
 * chromium on PATH, which GitHub's ubuntu runners carry).
 *
 * Map shapes are links inside an <svg>; their size is the geography's, which
 * the criterion exempts as essential. Elements hidden until focus (the skip
 * link) are measured only if visible.
 *
 * Run after `npm run build`: `npm run targets`.
 *
 * `npm run places -- 360` instead exercises the census reader on all 830
 * district and local-government pages at that width (check-census.mjs). CI
 * runs it as its own job per width on pull requests.
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { checkCensus } from "./check-census.mjs";

const OUT = path.join(process.cwd(), "out");
if (!fs.existsSync(path.join(OUT, "index.html"))) {
  console.error("check-targets: no out/. Run `npm run build` first.");
  process.exit(1);
}

// One page per template, plus the long-tail and longest-name cases.
const PAGES = [
  "/",
  "/np/",
  "/np/bagmati/",
  "/np/bagmati/dhading/",
  "/np/karnali/humla/simkot/",
  "/topics/infrastructure/",
  "/topics/elections/",
  "/topics/population/",
  "/indicators/",
  "/indicators/literacy-rate/",
  "/system/",
  "/indicators/households-by-lighting/",
  "/indicators/gdp-per-capita-usd/",
  "/places/",
  "/compare/",
  "/rankings/",
  "/datasets/",
  "/about/",
  "/this-page-does-not-exist/",
];
// 1024 is a small laptop and 1920 a full desktop screen.
const WIDTHS = [375, 1440, 360, 768, 1024, 1920, 390, 430];
const readers = ["/", "/indicators/", "/compare/", "/datasets/"];
const profiles = ["/np/bagmati/dhading/", "/np/karnali/humla/simkot/"];
const core = [...readers, ...profiles, "/indicators/literacy-rate/", "/system/", "/about/"];
const screenshots = process.env.QA_SCREENSHOTS;
const placesArg = process.argv.indexOf("--places");
const placesWidth = placesArg === -1 ? null : Number(process.argv[placesArg + 1]);
if (placesWidth !== null && !(placesWidth >= 320)) {
  console.error("check-targets: --places needs a width in pixels, such as 360 or 1440.");
  process.exit(1);
}
// Tabs sharing one Chrome. On four cores, 64 places took 54 s with one tab,
// 36 s with four and 25 s with six.
const PLACE_TABS = 6;
if (screenshots) fs.mkdirSync(screenshots, { recursive: true });

async function capture(page, name, width) {
  if (!screenshots || ![375, 390, 430, 1440].includes(width)) return;
  const { cssContentSize } = await page.send("Page.getLayoutMetrics");
  const { data } = await page.send("Page.captureScreenshot", {
    format: "jpeg", quality: 85, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height: Math.min(cssContentSize.height, 2400), scale: 1 },
  });
  fs.writeFileSync(path.join(screenshots, name + "-" + width + ".jpg"), Buffer.from(data, "base64"));
}

// Keep public comparison captures separate from the required local export checks.
// A slow or unavailable production origin must not prevent a fix from shipping.
async function capturePublished(page) {
  for (const width of [375, 1440]) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width, height: 900, deviceScaleFactor: 1, mobile: width < 768,
    });
    const loaded = page.once("Page.loadEventFired");
    const result = await page.send("Page.navigate", { url: "https://datanepal.org/" });
    if (result.errorText) throw new Error(result.errorText);
    await loaded;
    const { result: info } = await page.send("Runtime.evaluate", {
      expression: `(async () => {
        await document.fonts.ready;
        for (let n = 0; n < 60; n++) {
          if (document.querySelector(".dn-viewport") && document.querySelector("#dn-indicator")) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        const visible = selector => !!document.querySelector(selector)?.getClientRects().length;
        const bounds = selector => document.querySelector(selector)?.getBoundingClientRect();
        return {
          revision: document.querySelector('meta[name="datanepal-revision"]')?.content,
          width: innerWidth,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          summary: visible(".dn-summary"),
          controlsRight: bounds(".dn-controls")?.left > bounds(".dn-all")?.right,
          picker: visible("#dn-indicator"),
          list: visible(".dn-list"),
          tabs: [...document.querySelectorAll(".dn-tabs button")].filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => b.textContent),
          relief: !!document.querySelector('.dn-viewport image.dn-relief')
        };
      })()`,
      awaitPromise: true, returnByValue: true,
    });
    console.log("Published homepage", JSON.stringify(info.value));
    if (info.value?.revision) await capture(page, "published-home", width);
  }
}

// The server below answers a missing file with the 404 page, so a page here
// that was renamed or stopped being built would be measured as the 404 page
// and pass. Every page but the deliberate one must exist before anything is
// measured.
const NOT_FOUND = "/this-page-does-not-exist/";
const missing = PAGES.filter(
  (p) => p !== NOT_FOUND && !fs.existsSync(path.join(OUT, p, "index.html")),
);
if (missing.length) {
  console.error(
    `check-targets: not in the build, so not measured: ${missing.join(", ")}. ` +
      "Update PAGES to a page that exists.",
  );
  process.exit(1);
}

/* ------------------------------------------------------------ static server */

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
  ".png": "image/png",
  ".xml": "application/xml",
};
// Set to a page's HTML, the server answers as 3G would: first what that HTML
// names, then the code it loads later (the map), then the next page's data.
let slowAfter = null;
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (slowAfter !== null) {
    const late = url.endsWith(".js") && !slowAfter.includes(path.basename(url));
    const ms = url.endsWith(".txt") ? 2000 : late ? 500 : 0;
    if (ms) await new Promise((r) => setTimeout(r, ms));
  }
  let file = path.join(OUT, url);
  if (!file.startsWith(OUT)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory())
    file = path.join(file, "index.html");
  if (!fs.existsSync(file)) {
    res.writeHead(404, { "content-type": TYPES[".html"] });
    return res.end(fs.readFileSync(path.join(OUT, "404.html")));
  }
  res.writeHead(200, {
    "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
  });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

/* ------------------------------------------------------------------ chrome */

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  for (const name of [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
  ]) {
    try {
      return execFileSync("which", [name], { encoding: "utf8" }).trim();
    } catch {
      /* next */
    }
  }
  return null;
}

const chromePath = findChrome();
if (!chromePath) {
  console.error(
    "check-targets: no Chrome found. Install Chrome or set CHROME_PATH to a Chrome or Chromium binary.",
  );
  server.close();
  process.exit(1);
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dn-targets-"));
const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--hide-scrollbars",
    // The place tabs run side by side; none may be slowed for being behind.
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
// Kept so a launch that fails can say why; Chrome is chatty on stderr even
// when healthy, so only the tail is ever printed.
let chromeStderr = "";
chrome.stderr.on("data", (d) => {
  chromeStderr = (chromeStderr + d).slice(-4000);
});
let chromeExit = null;
chrome.once("exit", (code, signal) => {
  chromeExit = signal ?? code;
});

/*
  A cold GitHub runner has taken longer than 10 s to bring Chrome up (PR 94,
  2026-12-21: one failure in fifteen runs, nothing to do with the change), so
  it gets 45. A Chrome that exits is reported at once rather than waited out,
  and either way the error carries the tail of its stderr -- "Chrome did not
  start" alone gave nothing to go on.
*/
const CHROME_START_MS = 45_000;

async function devtoolsPort() {
  const file = path.join(profile, "DevToolsActivePort");
  const started = Date.now();
  while (Date.now() - started < CHROME_START_MS) {
    if (fs.existsSync(file)) {
      const port = fs.readFileSync(file, "utf8").split("\n")[0];
      if (port) return port;
    }
    if (chromeExit !== null) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const why =
    chromeExit !== null
      ? `exited (${chromeExit}) before opening its DevTools port`
      : `did not open its DevTools port within ${CHROME_START_MS / 1000} s`;
  const tail = chromeStderr.trim().split("\n").slice(-15).join("\n");
  throw new Error(`Chrome ${why}: ${chromePath}${tail ? `\n--- stderr ---\n${tail}` : ""}`);
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  };
  return new Promise((resolve, reject) => {
    ws.onerror = reject;
    ws.onopen = () =>
      resolve({
        send: (method, params = {}) =>
          new Promise((res, rej) => {
            pending.set(++id, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id, method, params }));
          }),
        once: (method) =>
          new Promise((res) => {
            const list = listeners.get(method) ?? [];
            const fn = (p) => {
              listeners.set(
                method,
                list.filter((f) => f !== fn),
              );
              res(p);
            };
            list.push(fn);
            listeners.set(method, list);
          }),
        close: () => ws.close(),
      });
  });
}

/* ------------------------------------------------------------- the measure */

// Runs inside the page. Returns the targets that fail, with enough to find them.

// Run against the hydrated export, not a duplicate fixture or standalone preview.
async function exerciseExplorer() {
  const find = (selector) => document.querySelector(selector);
  const wait = async (predicate, description) => {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(description);
  };
  const choose = (el, match) => {
    const option = [...el.options].find((o) => match(o.textContent));
    if (!option) throw new Error("Missing option: " + el.getAttribute("aria-label"));
    el.value = option.value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const assertWidth = () => {
    if (document.documentElement.scrollWidth > innerWidth + 1) {
      throw new Error("Horizontal overflow at " + innerWidth);
    }
  };
  assertWidth();
  // A phone has the same five links at the foot of every page, and no Menu.
  const tabs = [...document.querySelectorAll(".site-tabs a")].filter((a) => a.offsetHeight >= 44);
  if (tabs.length !== (innerWidth < 720 ? 5 : 0)) throw new Error("Wrong phone links: " + tabs.length);
  if (innerWidth < 720 && (find("#open-menu").offsetHeight ||
      document.querySelectorAll(".site-tabs [aria-current]").length !== 1)) {
    throw new Error("Phone menu shown twice, or no current page marked");
  }
  if (location.pathname === "/compare/") {
    await wait(() => find("#compare-add:not(:disabled)"), "comparison index");
    const tab = (label) => [...document.querySelectorAll(".cmp-tabs button")]
      .find((el) => el.textContent === label);
    const topic = (label) => [...document.querySelectorAll(".comparison .dn-levels button")]
      .find((el) => el.textContent === label).click();
    topic("Communities");
    await wait(() => find(".cmp-groups"), "religion side by side");
    assertWidth();
    topic("Economy");
    await wait(() => document.querySelectorAll("#cmp-poverty_rate .cmp-span").length === 2, "poverty ranges");
    topic("Environment");
    await wait(() => find("#cmp-disaster_deaths .cmp-track") && find("#cmp-rainfall_annual .cmp-track"), "disasters and rainfall");
    assertWidth();
    find(".cmp-choices summary").click();
    choose(find("#cmp-measure"), (s) => s === "Literacy rate");
    await wait(() => tab("Figures") && find(".cmp-chart h2").textContent.startsWith("Literacy rate"), "literacy");
    document.querySelectorAll(".compare-actions button[aria-pressed]")[1].click();
    await wait(() => find(".cmp-caption").textContent.includes("from Rautahat"), "reference");
    tab("% change").click();
    await wait(() => tab("% change").getAttribute("aria-pressed") === "true", "percentage change");
    tab("Figures").click();
    await wait(() => tab("Figures").getAttribute("aria-pressed") === "true", "figures");
    await wait(() => find(".cmp-history input"), "history");
    const slider = find(".cmp-history input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, "0");
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(() => find(".cmp-eyebrow").textContent.includes("2011"), "earlier year");
    await wait(() => new URLSearchParams(location.search).get("year") === "2011", "history URL");
    const shared = location.href;
    find(".cmp-chart-head button").click();
    await wait(() => find(".cmp-chart tbody")?.rows.length === 2, "history table");
    assertWidth();
    return shared;
  }
  if (location.pathname === "/datasets/") {
    find(".dn-source-filter summary").click();
    choose(find(".source-tools select"), (s) => s === "World Bank");
    await wait(() => find("#worldbank-npl") && !find("#nso-nphc-2021"), "source filter");
    location.hash = "nso-nphc-2021";
    await wait(() => find("#nso-nphc-2021 details[open]"), "source anchor");
    if (!find('#nso-nphc-2021 a[href="/indicators/literacy-rate/"]')) {
      throw new Error("Missing census indicator link");
    }
    assertWidth();
    return;
  }
  if (location.pathname === "/indicators/") {
    const more = find(".dn-show-all");
    const rows = [...more.closest("section").querySelectorAll("li")];
    const shown = () => rows.filter((li) => li.offsetHeight).length;
    if (shown() !== 4) throw new Error("A topic should open with 4 rows, not " + shown());
    more.click();
    await wait(() => shown() === rows.length, "Show every row of a topic");
    if (!rows[4].contains(document.activeElement)) throw new Error("Focus lost after Show all");
    [...document.querySelectorAll(".dn-levels button")].find(b => b.textContent === "District").click();
    await wait(() => location.search.includes("coverage=district"), "district filter");
    await wait(() => !find('a[href="/indicators/gdp-per-capita-usd/"]') &&
      find('a[href="/indicators/literacy-rate/"]'), "coverage mismatch");
    return;
  }
  await wait(() => find(".dn-reader h3")?.textContent === "Population", "Default population");
  const viewport = find(".dn-viewport");
  if (viewport.scrollHeight > viewport.clientHeight + 1) {
    throw new Error("Unzoomed country map needs vertical scrolling");
  }
  const phone = innerWidth < 720;
  const confirmPlace = async (name) => {
    if (!phone) return;
    await wait(() => find(".dn-preview[open] h2")?.textContent === name, name + " preview");
    if (document.querySelectorAll(".dn-preview dd").length !== 3) throw new Error("Missing place figures");
    find(".dn-preview .dn-sheet-actions button").click();
    await wait(() => !find(".dn-preview"), "Close place sheet");
  };
  const rail = label => [...document.querySelectorAll(".dn-rail button")].find(b => b.textContent === label);
  const censusTab = () => [...document.querySelectorAll(".dn-tabs button")].find(b => b.textContent === "Census");
  const switcher = () => find("#dn-indicator");
  const checkOrder = (ids) => {
    const options = [...switcher().options];
    const buttons = [...document.querySelectorAll(".dn-list button")];
    if (ids.some((id, i) => options[i]?.value !== id ||
        buttons[i]?.firstChild?.textContent !== options[i]?.textContent)) {
      throw new Error("Wrong indicator order: " + options.map(o => o.value).join(", "));
    }
  };
  checkOrder(["population", "literacy_rate", "gdp_current_npr", "cpi_inflation_fiscal_year"]);
  for (const label of ["GDP (current NPR)", "Inflation", "Constituency seats", "Population"]) {
    choose(switcher(), s => s === label);
    await wait(() => label === "Constituency seats" ? find(".dn-reader .dn-party") :
      find(".dn-reader h3")?.textContent === label && find(".dn-figure")?.textContent, "Select " + label);
  }
  if (!phone && !censusTab()?.offsetWidth) throw new Error("Missing Census tab");
  if (!phone && !find(".dn-row button:nth-child(4)").checkVisibility({ visibilityProperty: true }))
    throw new Error("Education should be visible at this width");
  if (innerWidth < 720) {
    const controls = find(".dn-controls").getBoundingClientRect();
    const all = find(".dn-all").getBoundingClientRect();
    if (find(".dn-summary").offsetHeight || controls.left < all.right || controls.top < viewport.getBoundingClientRect().bottom - 1)
      throw new Error("Mobile map control overlap or default preview");
    await wait(() => find(".dn-choose")?.offsetHeight >= 44, "Mobile indicator picker");
    const cards = [...document.querySelectorAll(".dn-facts button")];
    if (cards.length !== 4 || !cards[0].textContent.includes("29,164,578") ||
        !cards[1].textContent.includes("76.2%") || !cards[2].textContent.includes("GDP") ||
        !cards[3].textContent.includes("Inflation")) throw new Error("Incorrect mobile highlights");
    cards[1].click();
    await wait(() => find(".dn-reader h3").textContent === "Literacy rate", "Tap literacy card");
    find(".dn-choose").click();
    await wait(() => find(".dn-sheet[open] input"), "Indicator search");
    const input = find(".dn-sheet input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "inflation");
    input.dispatchEvent(new Event("input", { bubbles:true }));
    await wait(() => find(".dn-results button")?.textContent.includes("Inflation"), "Filter indicators");
    find(".dn-results button").click();
    await wait(() => !find(".dn-sheet[open]") && find(".dn-reader h3").textContent === "Inflation", "Select inflation");
    rail("Population").click();
    await wait(() => find(".dn-reader h3").textContent === "Population", "Return to population");
    find(".dn-expand").click();
    await wait(() => find("#atlas[data-expanded=true]"), "Expanded map");
    find(".dn-expand").click();
    await wait(() => find("#atlas[data-expanded=false]"), "Close map");
    window.scrollTo(0,0);
  } else if ([".dn-phone", ".dn-expand"].some((s) => find(s)?.offsetHeight)) {
    throw new Error("Mobile content on wide layout");
  }
  // Opening and closing the full map changes its position in the viewport.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const frame = viewport.getBoundingClientRect();
  const labels = [...viewport.querySelectorAll(".dn-labels text")];
  if (labels.length !== 9 || find(".dn-viewport [data-active=true]") ||
      find(".dn-summary h2").textContent !== "Nepal" || find(".dn-heading h2").textContent !== "National indicators") {
    throw new Error("Missing classic atlas preview or national reader");
  }
  // The mountains are one picture over the fills. It has to arrive, stay out of
  // the pointer's way, and lie on the same drawing as the district shapes.
  const shapes = [...viewport.querySelectorAll("path.dn-shape")];
  if (shapes.length !== 77) throw new Error("Expected 77 district shapes, found " + shapes.length);
  await wait(() => find("image.dn-relief"), "Mountain relief");
  const relief = find("image.dn-relief");
  const picture = new Image();
  picture.src = relief.href.baseVal;
  await picture.decode().catch(() => { throw new Error("Mountain relief did not load: " + picture.src); });
  if (getComputedStyle(relief).pointerEvents !== "none") throw new Error("Mountain relief blocks the map");
  const over = relief.getBBox();
  for (const shape of shapes) {
    const b = shape.getBBox();
    if (b.x < over.x || b.y < over.y || b.x + b.width > over.x + over.width || b.y + b.height > over.y + over.height)
      throw new Error("Mountain relief does not cover " + shape.id);
  }
  for (const el of labels) {
    const r = el.getBoundingClientRect();
    if (!r.width) throw new Error("Hidden district label: " + el.textContent);
    if (r.left < frame.left || r.right > frame.right || r.top < frame.top || r.bottom > frame.bottom) {
      throw new Error("Clipped district label: " + el.textContent);
    }
  }
  find('button[aria-label="Zoom in"]').click();
  await wait(() => find(".dn-summary").hidden, "Zoom");
  find('.dn-controls button:last-child').click();
  await wait(() => !find(".dn-summary").hidden, "Reset zoom");
  // The name in the header starts the homepage again after a place is chosen.
  find('a[aria-label="Humla district"]').dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true })
  );
  await confirmPlace("Humla");
  await wait(() => find(".dn-local-map path"), "Humla before restart");
  find(".masthead .wordmark").click();
  await wait(() => find(".dn-viewport") && find(".dn-heading h2").textContent === "National indicators" &&
    location.search === "" && scrollY === 0, "Restart from the site name");
  find('a[aria-label="Kathmandu district"]').dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true })
  );
  await confirmPlace("Kathmandu");
  await wait(() => find(".dn-summary h2").textContent === "Kathmandu" && find(".dn-local-map") &&
    find(".dn-reader h3").textContent === "Population", "Kathmandu population");
  checkOrder(["population", "literacy_rate", "households", "absent_population_abroad"]);
  await wait(() => find(".dn-change")?.textContent.includes("297,347"), "Kathmandu district growth");
  censusTab().click();
  await wait(() => switcher().options.length === 23, "Census measures");
  checkOrder(["population", "literacy_rate"]);
  choose(switcher(), s => s === "Literacy rate");
  await wait(() => find(".dn-figure")?.textContent === "89.2%", "Kathmandu literacy");
  await wait(() => switcher().options.length === 23 && find(".dn-literacy"), "Kathmandu census");
  const verifyHistory = async (place) => {
    await wait(() => find(".dn-change")?.textContent.includes("percentage points"), place + " change");
    if (!find(".dn-reader a[href*='population-2011']") || !find(".dn-reader a[href*='censusresults']"))
      throw new Error(place + " missing sources");
    if (find("a[download]") || /download csv/i.test(document.body.textContent))
      throw new Error(place + " has a download control");
    choose(switcher(), s => s === "Households");
    await wait(() => find(".dn-reader h3").textContent === "Households" &&
      find(".dn-change")?.textContent.includes("%"), place + " household change");
    choose(switcher(), s => s === "Literacy rate");
    await wait(() => find(".dn-literacy"), place + " literacy chart");
    assertWidth();
  };
  await verifyHistory("Kathmandu");
  const local = () => find('select[aria-label="Choose local government"]');
  await wait(() => local()?.options.length > 1, "Local bundle failed");
  await wait(() => document.querySelectorAll(".dn-local-map path").length === local().options.length - 1, "Local boundaries");
  find('a[aria-label="Kathmandu local government"]').dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true })
  );
  await confirmPlace("Kathmandu");
  await wait(() => find(".dn-figure")?.textContent === "90.5%", "City literacy");
  await verifyHistory("Kathmandu");
  if (!find(".dn-summary").offsetHeight) throw new Error("Place still hidden after selecting city");
  assertWidth();
  await wait(() => new URLSearchParams(location.search).get("place") === "bagmati/kathmandu/kathmandu",
    "Kathmandu city link");
  const city = location.href;
  find(".dn-reader .dn-rule button").click();
  await wait(() => find(".dn-reader tbody")?.rows.length === 2, "Paired history");
  find(phone ? "#atlas .dn-between button:nth-child(2)" : ".dn-trail > button").click();
  await wait(() => find(".dn-directory").open, "Place directory");
  [...document.querySelectorAll(".dn-directory > button")]
    .find((b) => b.firstChild.textContent === "Humla").click();
  await wait(() => [...local().options].some((o) => o.textContent === "Simkot"), "Humla");
  choose(local(), (s) => s === "Simkot");
  await wait(() => find(".dn-summary h2").textContent === "Simkot", "Rural selection");
  assertWidth();
  await wait(() => new URLSearchParams(location.search).get("place")?.endsWith("/simkot"), "Simkot URL");
  await verifyHistory("Simkot");
  await wait(() => new URLSearchParams(location.search).get("view") === "Census" &&
    new URLSearchParams(location.search).get("measure") === "literacy_rate", "Simkot census link");
  const shared = location.href;
  find(phone ? ".site-tabs a" : ".dn-trail > div button:nth-child(2)").click();
  await wait(() => find(".dn-heading h2").textContent === "National indicators" && find(".dn-viewport"), "National reset");
  return [shared, city];
}

async function checkRestored() {
  const compare = location.pathname === "/compare/";
  for (let i = 0; i < 100; i++) {
    const matches = compare
      ? document.querySelector(".cmp-eyebrow")?.textContent.includes("2011") &&
        document.querySelector(".cmp-chart h2")?.textContent.startsWith("Literacy rate")
      : document.querySelector(".dn-summary h2")?.textContent ===
          (location.search.includes("simkot") ? "Simkot" : "Kathmandu") &&
        Boolean(document.querySelector(".dn-literacy")) &&
        document.querySelector(".dn-tabs button[aria-pressed=true]")?.textContent === "Census" &&
        document.querySelector(".dn-figure")?.textContent ===
          (location.search.includes("simkot") ? "66.4%" : "90.5%");
    if (matches && document.documentElement.scrollWidth <= innerWidth + 1) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

// The map writes its own address when it starts, and Next takes that for a newer
// navigation: a link tapped just before was dropped. Tap as soon as links work.
async function tapWhileLoading() {
  const footer = () => document.querySelector('.site-footer a[href="/about/"]');
  const ready = (a) => a && Object.keys(a).some((k) => k.startsWith("__reactProps"));
  for (let i = 0; i < 2000 && !ready(footer()); i++)
    await new Promise((resolve) => setTimeout(resolve, 5));
  footer().click();
  for (let i = 0; i < 100; i++) {
    if (location.pathname === "/about/") return "";
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return "the tap was dropped";
}

function measure() {
  const sel =
    'a[href], button, select, input:not([type=hidden]), summary, [role=button], [role=tab], [role=slider], [role=combobox], [tabindex]:not([tabindex="-1"])';
  const visible = (e) => {
    if (e.closest("[aria-hidden=true]")) return false;
    const cs = getComputedStyle(e);
    if (cs.visibility === "hidden" || cs.display === "none") return false;
    const r = e.getBoundingClientRect();
    // Visually hidden until focus (the skip link, sr-only): clipped to
    // nothing, so not a target until it is shown, when it is 36 px tall.
    if (cs.clipPath !== "none" || cs.clip.startsWith("rect")) return false;
    return r.width > 1 && r.height > 1;
  };
  const targets = [...document.querySelectorAll(sel)].filter(
    (e) => visible(e) && (!e.closest("svg") || e.tagName.toLowerCase() === "svg"),
  );
  // A control wrapped in a <label> is hit anywhere on the label.
  const rects = targets.map((e) =>
    e.tagName === "INPUT" && e.closest("label")
      ? e.closest("label").getBoundingClientRect()
      : e.getBoundingClientRect(),
  );
  const inSentence = (e) => {
    if (e.tagName !== "A" || getComputedStyle(e).display !== "inline") return false;
    const block = e.parentElement?.closest("p, li, dd, td, figcaption");
    if (!block) return false;
    const rest = block.textContent
      .replace(e.textContent, "")
      .replace(/[\s·,|()–—-]+/g, " ")
      .trim();
    return rest.length > 12;
  };
  const fails = [];
  targets.forEach((e, i) => {
    const r = rects[i];
    if (r.width >= 23.5 && r.height >= 23.5) return;
    if (inSentence(e)) return;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const crowded = rects.some((q, j) => {
      if (j === i) return false;
      const nx = Math.max(q.left, Math.min(cx, q.right));
      const ny = Math.max(q.top, Math.min(cy, q.bottom));
      if (Math.hypot(nx - cx, ny - cy) < 12) return true;
      if (q.width < 23.5 || q.height < 23.5) {
        return Math.hypot(q.left + q.width / 2 - cx, q.top + q.height / 2 - cy) < 24;
      }
      return false;
    });
    if (!crowded) return;
    fails.push({
      tag: e.tagName.toLowerCase(),
      text: (e.getAttribute("aria-label") || e.textContent)
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 40),
      size: `${Math.round(r.width)}x${Math.round(r.height)}`,
    });
  });
  return fails;
}

/* --------------------------------------------------------------------- run */

let failures = 0;
let checked = 0;
try {
  const port = await devtoolsPort();
  const openPage = async () => {
    const target = await (
      await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })
    ).json();
    const opened = await connect(target.webSocketDebuggerUrl);
    await opened.send("Page.enable");
    return opened;
  };
  if (placesWidth !== null) {
    const tabs = [];
    for (let n = 0; n < PLACE_TABS; n++) {
      const tab = await openPage();
      await tab.send("Emulation.setDeviceMetricsOverride", {
        width: placesWidth, height: 900, deviceScaleFactor: 1, mobile: placesWidth < 720,
      });
      await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      tabs.push(tab);
    }
    const bad = await checkCensus(tabs, origin, placesWidth);
    for (const tab of tabs) tab.close();
    if (bad) throw new Error(bad + " census views failed");
  }
  const page = await openPage();
  for (const p of placesWidth === null ? ["/np/", ...profiles] : []) {
    slowAfter = fs.readFileSync(path.join(OUT, p, "index.html"), "utf8");
    await page.send("Page.navigate", { url: origin + p });
    const { result } = await page.send("Runtime.evaluate", {
      expression: `(${tapWhileLoading})()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.value !== "")
      throw new Error(`${p} About link while loading: ${result.value ?? result.description}`);
  }
  slowAfter = null;
  for (const width of placesWidth === null ? WIDTHS : []) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 768,
    });
    const full = width === 375 || width === 1440;
    for (const p of full ? PAGES : [390, 430].includes(width) ? ["/"] : core) {
      const loaded = page.once("Page.loadEventFired");
      await page.send("Page.navigate", { url: origin + p });
      await loaded;
      // Client components (charts, explorers) render after hydration.
      await new Promise((r) => setTimeout(r, 600));
      if (profiles.includes(p)) {
        await capture(page, p.split("/").filter(Boolean).pop() + "-population", width);
        const pyramid = await page.send("Runtime.evaluate", {
          expression: `(async () => {
            for (let n = 0; n < 100; n++) {
              const button = [...document.querySelectorAll(".dn-views button")]
                .find(b => b.textContent === "Age & sex");
              if (button) button.click();
              const bands = document.querySelectorAll(".dn-pyramid figure button");
              if (bands.length === 17) {
                bands[8].click();
                await new Promise(r => requestAnimationFrame(r));
                return document.documentElement.scrollWidth <= innerWidth + 1;
              }
              await new Promise(r => setTimeout(r, 50));
            }
          })()`, awaitPromise: true,
        });
        if (!pyramid.result.value) throw new Error("Pyramid layout at " + p + " " + width);
        await capture(page, p.split("/").filter(Boolean).pop() + "-pyramid", width);
        for (const topic of ["religion", "mother_tongue", "caste_ethnicity", "industry"]) {
          const ranked = await page.send("Runtime.evaluate", {
            expression: `(async () => {
              // These are listed under Census, not in the opening Overview.
              [...document.querySelectorAll(".dn-tabs button")].find(b => b.textContent === "Census").click();
              const code = "population_by_${topic}";
              for (let n = 0; n < 100; n++) {
                const picker = document.querySelector("#dn-indicator");
                if (picker.value !== code && picker.querySelector('[value="' + code + '"]')) {
                  picker.value = code;
                  picker.dispatchEvent(new Event("change", { bubbles: true }));
                }
                if (document.querySelector(".dn-groups li") && location.search.includes("${topic}")) {
                  return document.documentElement.scrollWidth <= innerWidth + 1;
                }
                await new Promise(r => setTimeout(r, 50));
              }
            })()`, awaitPromise: true,
          });
          if (!ranked.result.value) throw new Error(topic + " layout at " + p + " " + width);
          await capture(page, p.split("/").filter(Boolean).pop() + "-" + topic, width);
        }
        const reader = await page.send("Runtime.evaluate", {
          expression: `(async () => {
            for (let n = 0; n < 100; n++) {
              if (document.querySelector(".dn-local-map path") &&
                  document.querySelector(".dn-reader h3")?.textContent === "Work by industry") {
                const picker = document.querySelector("#dn-indicator");
                picker.value = "literacy_rate";
                picker.dispatchEvent(new Event("change", { bubbles: true }));
              }
              if (document.querySelector(".dn-local-map path") && document.querySelector(".dn-literacy")) {
                return document.querySelector(".dn-summary h2").textContent;
              }
              await new Promise(resolve => setTimeout(resolve, 50));
            }
          })()`,
          awaitPromise: true,
        });
        if (reader.result.value !== (p.includes("humla") ? "Simkot" : "Dhading")) {
          throw new Error("Missing local map or literacy history at " + p);
        }
      }
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
        expression: `(${measure.toString()})()`,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(`${p}: ${exceptionDetails.text}`);
      if (core.includes(p)) {
        const layout = await page.send("Runtime.evaluate", {
          expression: `document.fonts.ready.then(() => {
            if (document.documentElement.scrollWidth > innerWidth + 1) {
              const el = [...document.body.querySelectorAll("*")].find(e =>
                !e.closest("svg") && e.getBoundingClientRect().right > innerWidth + 1
              );
              return "overflow " + el?.outerHTML.slice(0,160);
            }
            if (!document.querySelector('.site-footer a[href="/about/#maps"]') ||
                !document.querySelector('.site-footer .dn-top')) return "Missing classic footer";
            const controls = document.querySelectorAll(
              ".dn-controls :is(button,select), .cmp-tabs button, .source-tools :is(input,select), .indicator-tools :is(input,select)"
            );
            for (const el of controls) {
              const r = el.getBoundingClientRect();
              if (r.width && r.height && Math.min(r.width,r.height) < 43.5) return el.outerHTML.slice(0,120);
            }
            // The homepage's words and zoom buttons sit over the map, and once
            // ran across Taplejung on every window from 1001 to 1240 px.
            const names = [...document.querySelectorAll(".dn-viewport .dn-labels text")];
            for (const el of document.querySelectorAll(".dn-summary :is(h2,p,strong,a), .dn-controls")) {
              const range = document.createRange();
              range.selectNodeContents(el);
              const a = range.getBoundingClientRect();
              if (!a.width) continue;
              for (const name of names) {
                const b = name.getBoundingClientRect();
                if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
                  return "map name " + name.textContent + " is covered by " + el.textContent;
                }
              }
            }
            return "ok";
          })`,
          awaitPromise: true,
        });
        if (layout.result.value !== "ok") throw new Error(p + " " + width + "px: " + layout.result.value);
        await capture(page, p.split("/").filter(Boolean).pop() || "home", width);
      }
      if (readers.includes(p)) {
        const run = await page.send("Runtime.evaluate", {
          expression: `(${exerciseExplorer.toString()})()`,
          awaitPromise: true,
          returnByValue: true,
        });
        if (run.exceptionDetails) {
          throw new Error(p + " " + width + "px " + run.exceptionDetails.exception?.description);
        }
        const links = [run.result.value].flat().filter(Boolean);
        for (const link of links) {
          const reopened = page.once("Page.loadEventFired");
          await page.send("Page.navigate", { url: "about:blank" });
          await reopened;
          const ready = page.once("Page.loadEventFired");
          await page.send("Page.navigate", { url: link });
          await ready;
          const restored = await page.send("Runtime.evaluate", {
            expression: `(${checkRestored.toString()})()`, awaitPromise: true,
          });
          if (!restored.result.value) throw new Error("Failed to restore " + link + " at " + width);
          const name = p === "/" ? (link.includes("simkot") ? "simkot-explorer" : "kathmandu-explorer") : "compare-history";
          await capture(page, name, width);
        }
      }
      checked++;
      for (const f of result.value) {
        failures++;
        console.error(`  ${width}px ${p}  <${f.tag}> "${f.text}" ${f.size}`);
      }
    }
  }
  if (screenshots && process.env.GITHUB_ACTIONS) {
    let timer;
    try {
      await Promise.race([
        capturePublished(page),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Timed out")), 30000);
        }),
      ]);
    } catch (error) {
      console.warn("Published comparison unavailable:", error.message);
    } finally {
      clearTimeout(timer);
    }
  }
  page.close();
} finally {
  if (chromeExit === null) {
    const exited = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await exited;
  }
  server.close();
  // Chrome's helper processes can outlive the browser on Linux and keep
  // writing into the profile, so a failed cleanup of a temp folder must not
  // decide the result: it once failed CI after every page had been measured.
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  } catch (e) {
    console.warn(`check-targets: could not remove ${profile} (${e.code})`);
  }
}

if (failures) {
  console.error(
    `check-targets FAILED — ${failures} target(s) under 24 px with a neighbour too close (WCAG 2.2 SC 2.5.8). Give them the \`hit\` utility (app/globals.css).`,
  );
  process.exit(1);
}
if (placesWidth === null) console.log(
  `check-targets ok — ${checked} page views (${PAGES.length} pages at 375/1440 px, ${core.length} at 360/768/1024/1920 px and home at 390/430 px), every target at least 24 px or clear of its neighbours`,
);
