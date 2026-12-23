// Run against the static export. Each navigation starts with a fresh document,
// including hydration and the lazy local-government data and boundary bundles.
//
// All 830 places are opened, by several tabs at once drawing from one queue.
// One tab took 17 minutes of a pull request's 20 (December 2026).
import fs from "node:fs";

const measures = [
  "Literacy rate",
  "Households",
  "Living abroad",
  "Population aged 5+",
  "Literate population",
  "Population",
  "Women’s literacy",
  "Men’s literacy",
  "Piped water",
  "Internet at home",
  "Electric lighting",
  "Toilet access",
  "Firewood for cooking",
  "Reported disability",
  "Employment",
  "Abroad for paid work",
];

async function exercise(p, titles) {
  const one = (s) => document.querySelector(s);
  const all = (s) => Array.from(document.querySelectorAll(s));
  const phone = innerWidth < 720;
  const issues = [];
  function check(ok, label) {
    if (!ok) issues.push(label);
  }
  async function wait(test, label) {
    const start = performance.now();
    while (!test()) {
      if (performance.now() - start > 5000) throw new Error(label);
      await new Promise((r) => setTimeout(r, 10));
    }
  }
  const text = (s) => one(s)?.textContent;
  const format = (v, i) =>
    i === 0 || i > 5 ? v.toFixed(1) + "%" : v.toLocaleString("en-US");
  const values = p.values.map(format);
  const link = "/np/" + p.path + "/";
  const selected = () => text(".dn-summary h2") === p.name && one(".dn-local-map path");
  const checkWidth = (stage) =>
    check(document.documentElement.scrollWidth <= innerWidth + 1, stage + " overflow");
  try {
    await wait(
      () => selected() && one(".dn-literacy") && (!phone || one(".dn-choose")),
      "restore literacy",
    );
    await document.fonts.ready;
    check(
      text(".dn-figure") === values[0] &&
        text(".dn-literacy").includes(format(p.prior[0], 0)),
      "literacy history",
    );
    check(text(".dn-summary strong") === values[0], "summary");
    check(
      one(".dn-summary select").value === (p.level === 3 ? p.id : ""),
      "local selection",
    );
    check(one('.dn-rule a[href="' + link + '#profile"]'), "full profile link");
    for (const a of all('.dn-home a[href^="/compare/?p="]')) {
      check(new URL(a.href).searchParams.get("p") === p.path, "comparison destination");
    }
    check(
      one(".dn-summary .dn-tools a:last-child")?.getAttribute("href") ===
        "/compare/?p=" + p.path,
      "compare link",
    );
    checkWidth("history");
    if (phone) {
      one(".dn-choose").click();
      await wait(() => one(".dn-sheet[open]"), "indicator sheet");
    }
    const rows = all(phone ? ".dn-results button" : ".dn-list button");
    await wait(
      () => rows.every((b) => b.querySelector("strong").textContent),
      "figure beside every indicator",
    );
    const byTitle = new Map(
      rows.map((b) => [
        (phone ? b.querySelector("span") : b).firstChild.textContent,
        b,
      ]),
    );
    titles.forEach((title, i) =>
      check(
        byTitle.get(title)?.querySelector("strong")?.textContent === values[i],
        title,
      ),
    );
    byTitle.get("Population").click();
    await wait(
      () =>
        text(".dn-reader h3") === "Population" &&
        location.search.includes("measure=population"),
      "population",
    );
    check(text(".dn-figure") === values[5], "population reader");
    checkWidth("population");
    const share = (n, of) => ((100 * n) / of).toFixed(n / of < 0.01 ? 2 : 1) + "%";
    const before = p.prior[5],
      after = p.values[5];
    const years = ["2011", "2021"];
    const counts = [format(before, 5), values[5]];
    const bars = all(".dn-reader .dn-bar");
    check(
      bars.length === 2 &&
        bars.every(
          (bar, i) =>
            bar.querySelector("span").textContent === years[i] &&
            bar.querySelector("strong").textContent === counts[i],
        ),
      "population history",
    );
    const summary = text(".dn-reader .dn-change") || "";
    const delta = after - before;
    const pct = Number(summary.match(/[(]([0-9.]+)%[)]/)?.[1]);
    const expected = Math.abs((100 * delta) / before);
    check(
      !delta
        ? summary.includes("unchanged")
        : summary.includes(delta > 0 ? "grew" : "fell") &&
            summary.includes(format(Math.abs(delta), 5)) &&
            pct > 0 &&
            Math.abs(pct - expected) <= (expected < 0.1 ? 0.00501 : 0.05001),
      "growth",
    );
    check(
      one('.dn-reader a[href*="population-2011"]') &&
        one('.dn-reader a[href*="censusresults"]'),
      "population sources",
    );
    if (p.level === 3)
      check(/excludes? institutions/i.test(text(".dn-reader")), "local count basis");
    one(".dn-reader .dn-rule button").click();
    await wait(() => one(".dn-reader tbody"), "population table");
    check(
      all(".dn-reader tbody tr").length === 2 &&
        all(".dn-reader tbody tr").every(
          (row, i) =>
            row.cells[0].textContent === years[i] &&
            row.cells[1].textContent === counts[i],
        ),
      "population table values",
    );
    const mode = (name) =>
      all(".dn-views button").find((b) => b.textContent.startsWith(name));
    mode("Overview").click();
    await wait(
      () => mode("Overview").getAttribute("aria-pressed") === "true",
      "compare parent",
    );
    check(
      all(".dn-reader tbody tr")[1]?.cells[1].textContent === format(p.parentBase, 5) &&
        text(".dn-reader .dn-change").includes(p.parentName),
      "parent population",
    );
    checkWidth("parent table");
    one(".dn-reader .dn-rule button").click();
    await wait(
      () => text(".dn-portion strong") === share(after, p.parentBase),
      "parent chart",
    );
    checkWidth("parent chart");
    // Every place appears in the ranking's table and the chosen one is marked.
    mode(p.level === 2 ? "Districts in" : "Local governments in").click();
    await wait(() => one(".dn-peers"), "peer ranking");
    check(
      text('.dn-peers [aria-pressed="true"]').includes(p.name) &&
        all(".dn-peers button").length === Math.min(7, p.peers),
      "peer rows",
    );
    checkWidth("peer ranking");
    one(".dn-reader .dn-rule button").click();
    await wait(() => all(".dn-reader tbody tr").length === p.peers, "peer table");
    one(".dn-reader .dn-rule button").click();
    mode("History").click();
    await wait(() => text(".dn-reader .dn-bar span") === "2011", "history restored");

    mode("Age & sex").click();
    await wait(
      () =>
        all(".dn-pyramid figure button").length === 17 &&
        location.search.includes("measure=age_sex"),
      "open pyramid",
    );
    const bands = all(".dn-pyramid figure button").reverse();
    const count = (n) => n.toLocaleString("en-US");
    const sum = (rows) => rows.reduce((n, r) => n + r[0] + r[1], 0);
    check(sum(p.bands) === after, "population by age");
    const groups = [p.bands.slice(0, 3), p.bands.slice(3, 13), p.bands.slice(13)];
    groups.forEach((g, i) => {
      const cell = all(".dn-pyramid dd")[i];
      check(
        cell.querySelector("small").textContent === count(sum(g)) &&
          cell.querySelector("strong").textContent ===
            ((100 * sum(g)) / after).toFixed(1) + "%",
        "age summary",
      );
    });
    // Districts share one scale between the census and the 2023 projection.
    // Nepal's marks share it too.
    const nepal = p.nepal.flat().map((n) => (n * after) / sum(p.nepal));
    const peak = Math.max(...p.bands.flat(), ...p.projection.flat(), ...nepal);
    bands.forEach((button, i) => {
      const bars = button.querySelectorAll("i");
      const age = i === 16 ? "80+" : 5 * i + "–" + (5 * i + 4);
      const [m, f] = p.bands[i];
      check(
        button.getAttribute("aria-label") ===
          "Age " + age + ", " + count(m) + " male, " + count(f) + " female",
        "age label " + i,
      );
      check(
        [m, f].every(
          (v, j) =>
            Math.abs(parseFloat(bars[j].style.width) - (v * 100) / peak) < 0.001,
        ),
        "pyramid scale",
      );
      check(Array.from(button.querySelectorAll("s")).length === 2, "Nepal marks");
    });
    bands[3].click();
    await wait(() => bands[3].getAttribute("aria-pressed") === "true", "select age");
    check(
      Array.from(bands[3].querySelectorAll("b"), (b) => b.textContent).join("|") ===
        p.bands[3].map(count).join("|"),
      "age detail",
    );
    checkWidth("pyramid");
    one(".dn-reader .dn-rule button").click();
    await wait(() => all(".dn-pyramid tbody tr").length === 17, "age table");
    all(".dn-pyramid tbody tr").forEach((row, i) => {
      const [m, f] = p.bands[i];
      check(
        [m, f, m + f].every((n, j) => row.cells[j + 1].textContent === count(n)),
        "age table " + i,
      );
    });
    checkWidth("age table");
    all(".dn-tabs button")
      .find((b) => b.textContent === "Census")
      .click();
    await wait(
      () => one('#dn-indicator [value="population_by_religion"]'),
      "census tab",
    );
    const picker = one("#dn-indicator");
    for (const { id, rows, residual, query, found, base } of p.topics) {
      picker.value = id;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(
        () =>
          location.search.includes("measure=" + id) &&
          one(".dn-reader .dn-groups ul")
            ?.getAttribute("aria-label")
            .startsWith(text(".dn-reader h3")),
        "open " + id,
      );
      const groupShare = (n) => {
        const s = (100 * n) / base;
        return s > 0 && s < 0.05 ? "<0.1%" : s.toFixed(1) + "%";
      };
      const named = rows.filter((r) => r.people > 0 && r.name !== residual);
      const drawn = [...named.slice(0, 6), ...rows.filter((r) => r.name === residual)];
      // The longest share drawn fills the row, Nepal's line included.
      const share = (r) => (100 * r.people) / base;
      const full = Math.max(...drawn.flatMap((r) => [share(r), r.nepal ?? 0]));
      const items = all(".dn-groups li");
      check(rows.reduce((n, r) => n + r.people, 0) === base, id + " total");
      check(
        items.length === drawn.length &&
          items.every(
            (item, i) =>
              item.querySelector("span").textContent === drawn[i].name &&
              item.querySelector("strong").textContent === count(drawn[i].people) &&
              item.querySelector("small").textContent === groupShare(drawn[i].people) &&
              Math.abs(
                parseFloat(item.querySelector("i").style.width) -
                  (100 * share(drawn[i])) / full,
              ) < 0.001 &&
              (drawn[i].nepal === undefined
                ? !item.querySelector("em")
                : Math.abs(
                    parseFloat(item.querySelector("em").style.left) -
                      (100 * drawn[i].nepal) / full,
                  ) < 0.001),
          ),
        id + " bars",
      );
      checkWidth(id);
      one(".dn-reader .dn-rule button").click();
      await wait(() => one(".dn-groups tbody tr"), id + " table");
      const cells = new Map(
        all(".dn-groups tbody tr").map((row) => [
          row.cells[0].textContent,
          row.cells[1].textContent,
        ]),
      );
      check(
        cells.size === rows.length &&
          rows.every((r) => cells.get(r.name) === count(r.people)),
        id + " table values",
      );
      check(
        one(".dn-groups tfoot td").textContent === count(base),
        id + " table total",
      );
      const women = all(".dn-groups .dn-tools button")[1];
      women.click();
      await wait(() => women.getAttribute("aria-pressed") === "true", "women by " + id);
      check(
        one(".dn-groups tfoot td").textContent ===
          count(rows.reduce((n, r) => n + r.women, 0)),
        id + " women total",
      );
      checkWidth(id + " table");
      if (!query) continue;
      const find = one(".dn-groups input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
        find,
        query,
      );
      find.dispatchEvent(new Event("input", { bubbles: true }));
      await wait(() => all(".dn-groups tbody tr").length < rows.length, id + " search");
      check(
        all(".dn-groups tbody th").some((th) => th.textContent === found),
        id + " search result",
      );
    }
    picker.value = "population";
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => text(".dn-reader h3") === "Population", "back to history");

    // Search from a different selection, including names shared by several parents.
    one(".dn-map .dn-between button").click();
    await wait(() => one(".dn-viewport"), "national map");
    const mapLink = () => one('#atlas svg a[href="' + link + '"]');
    if (p.level === 2) check(mapLink(), "district shape");
    one(".dn-all").click();
    const input = one(".dn-directory input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
      input,
      p.name,
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const match = () =>
      all(".dn-directory > button").find(
        (b) =>
          b.firstChild.textContent === p.name &&
          b.querySelector("small").textContent === p.context,
      );
    await wait(match, "directory result " + p.context);
    match().click();
    await wait(selected, "directory selection");
    check(text(".dn-figure") === values[5], "search value");
    if (p.level === 2) {
      one(".dn-map .dn-between button").click();
      await wait(mapLink, "district link");
    } else {
      const select = one(".dn-summary select");
      select.value = "";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(() => text(".dn-summary h2") === p.parentName, "parent district");
    }
    mapLink().dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    if (phone) {
      await wait(() => one(".dn-preview[open]"), "map preview");
      check(text(".dn-preview h2") === p.name, "preview name");
      check(
        all(".dn-preview dd")
          .map((d) => d.textContent)
          .join() === [values[5], values[0], values[1]].join(),
        "preview figures",
      );
      one(".dn-preview .dn-sheet-actions button").click();
    }
    await wait(selected, "map selection");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    check(
      text(".dn-figure") === values[5] &&
        !new URLSearchParams(location.search).has("place"),
      "share state",
    );
    checkWidth("map");
    const svg = one(".dn-local-map svg").getBoundingClientRect();
    for (const label of all(".dn-local-map text")) {
      const box = label.getBoundingClientRect();
      check(
        box.left >= svg.left - 1 &&
          box.right <= svg.right + 1 &&
          box.top >= svg.top - 1 &&
          box.bottom <= svg.bottom + 1,
        "clipped label " + label.textContent,
      );
    }
    check(
      all(".dn-local-map text").length === all(".dn-local-map path").length,
      "every place named",
    );
    if (p.level === 3) {
      check(
        mapLink()?.querySelector("path").getAttribute("fill") === "#bb2440",
        "highlight",
      );
      check(
        all(".dn-local-map text").some((t) => t.textContent === p.name),
        "selected label",
      );
    }
  } catch (err) {
    issues.push(err.message);
  }
  return issues;
}

export async function checkCensus(pages, origin, width) {
  const read = (name) =>
    JSON.parse(fs.readFileSync("generated/" + name + ".json", "utf8"));
  const parents = read("home");
  const districts = parents.filter((p) => p.level === 2);
  const locals = read("home-local");
  const places = [...districts, ...locals];
  if (
    districts.length !== 77 ||
    locals.length !== 753 ||
    new Set(places.map((p) => p.path)).size !== 830
  )
    throw new Error("Incomplete census places");
  // Every ranked topic, with a search that finds a group present in each place.
  const topics = [
    ["population_by_religion", "religion", undefined, "hind", "Hindu"],
    ["population_by_mother_tongue", "mother-tongue", "Others", "other", "Others"],
    ["population_by_caste_ethnicity", "caste-ethnicity", "Others", "other", "Others"],
    [
      "population_by_industry",
      "industry",
      "Not stated",
      "agri",
      "Agriculture, forestry and fishing",
      14983310,
    ],
    // Four answers, too few to need a search.
    [
      "population_by_school_attendance",
      "school-attendance",
      "Not stated",
      "",
      "",
      5676292,
    ],
  ].map(([id, file, residual, query, found, whole = 29164578]) => {
    const data = read("groups/" + file);
    const national = data.places[read("home").find((p) => p.level === 0).id];
    const people = national.filter((_, i) => i % 3 === 1).reduce((n, v) => n + v, 0);
    if (people !== whole) throw new Error("National total " + people + " for " + id);
    const inNepal = new Map(
      national.flatMap((g, i) =>
        i % 3 || data.names[g] === residual
          ? []
          : [[g, (100 * national[i + 1]) / people]],
      ),
    );
    return { id, residual, query, found, data, inNepal };
  });
  const failed = [];
  let next = 0;
  let checked = 0;
  async function checkPlace(page, p) {
    const census = read("profiles/" + p.id).find(
      (t) =>
        t.id === "population" && t.status === "actual" && t.start.startsWith("2021-"),
    );
    const bands = census.rows
      .filter((r) => r.member.startsWith("age_band="))
      .sort((a, b) => parseInt(a.member.slice(9)) - parseInt(b.member.slice(9)))
      .map((r) => [r.male, r.female]);
    const ranked = topics.map(({ data, inNepal, ...topic }) => {
      const flat = data.places[p.id];
      return {
        ...topic,
        base:
          {
            population_by_industry: p.workers,
            population_by_school_attendance: p.children,
          }[topic.id] ?? p.values[5],
        rows: flat
          .filter((_, i) => i % 3 === 0)
          .map((g, i) => ({
            name: data.names[g],
            people: flat[3 * i + 1],
            women: flat[3 * i + 2],
            nepal: inNepal.get(g),
          })),
      };
    });
    const parent = parents.find((x) => x.id === p.parent);
    const parentName = parent.name,
      parentPopulation = parent.values[5];
    // Local counts leave out institutions, so their whole is the same group.
    const siblings = places.filter((x) => x.parent === p.parent);
    const parentBase =
      p.level === 2 ? parentPopulation : siblings.reduce((n, x) => n + x.values[5], 0);
    const { projection = [], nepal } = read(
      "breakdowns/" + (p.level === 2 ? p.id : p.parent),
    )[p.id];
    const context = (p.level === 2 ? "District " : "Local government ") + parentName;
    const url =
      origin + "/np/" + p.path + "/?measure=literacy_rate&view=Census#indicators";
    const ready = page.once("Page.loadEventFired");
    await page.send("Page.navigate", { url });
    await ready;
    const run = await page.send("Runtime.evaluate", {
      expression:
        "(" +
        exercise.toString() +
        ")(" +
        JSON.stringify({
          ...p,
          bands,
          topics: ranked,
          projection,
          nepal,
          parentName,
          parentBase,
          peers: siblings.length,
          context,
        }) +
        "," +
        JSON.stringify(measures) +
        ")",
      awaitPromise: true,
      returnByValue: true,
    });
    if (run.exceptionDetails)
      throw new Error(run.exceptionDetails.exception?.description);
    const issues = run.result.value;
    if (issues.length) {
      failed.push(p.path);
      if (failed.length <= 30)
        console.error("Census issue", width, p.path, issues.join(", "));
    }
    checked++;
    if (checked === 5 && failed.length === 5)
      throw new Error("First five census checks failed");
    if (checked % 100 === 0) console.log("Census", width, checked, "checked");
  }
  await Promise.all(
    pages.map(async (page) => {
      while (next < places.length) await checkPlace(page, places[next++]);
    }),
  );
  // A tab that stopped early must not read as places that passed.
  if (checked !== places.length)
    throw new Error("Checked " + checked + " of " + places.length + " places");
  console.log(
    "Census",
    width,
    "77 districts, 753 local governments,",
    failed.length,
    "failed",
  );
  return failed.length;
}
