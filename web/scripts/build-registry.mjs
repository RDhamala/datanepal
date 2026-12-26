/*
  What the site keeps for each dataset, gathered from one folder per dataset.

  A dataset used to add a line to a dozen shared files here: its name on the
  sources page, which figures are held from the generic charts, its search
  words, its section on a topic page and on place pages. Two dataset branches
  always conflicted there (docs/adr/0022). Now it adds web/datasets/<name>/:

    site.json      names, which figures have a view of their own, how far down
                   each indicator reaches, and everyday search words
    data.ts        onPlace(place, ancestors): is there anything to show here?
    sections.tsx   its indicator pages, topic sections and place sections

  All three are optional, and nothing reads the folder's name. This writes
  web/generated/{site,aliases}.json, place-data.ts and sections.ts before every
  dev, build, typecheck and test, and none of them is committed.
*/

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LEVELS = ["constituency", "market", "province", "district", "local"];

const KEYS = {
  file: ["datasets", "indicators", "search"],
  dataset: ["title", "held", "ownView"],
  indicator: ["ownView", "page", "reaches"],
  search: ["words", "pages"],
};

/** Every folder's site.json as one. Throws, naming the file, on any clash. */
export function readSite(directory = path.join(WEB, "datasets")) {
  const site = { datasets: {}, indicators: {}, search: [] };
  const words = new Map();
  for (const folder of fs.readdirSync(directory).sort()) {
    const file = path.join(directory, folder, "site.json");
    if (!fs.existsSync(file)) continue;
    const fail = (why) => {
      throw new Error(`web/datasets/${folder}/site.json: ${why}`);
    };
    const only = (value, kind, where) => {
      for (const key of Object.keys(value))
        if (!KEYS[kind].includes(key)) fail(`unknown key "${key}" in ${where}`);
    };
    const own = JSON.parse(fs.readFileSync(file, "utf8"));
    only(own, "file", "the file");
    for (const [kind, one] of [
      ["datasets", "dataset"],
      ["indicators", "indicator"],
    ])
      for (const [id, value] of Object.entries(own[kind] ?? {})) {
        only(value, one, id);
        if (site[kind][id]) fail(`${id} is already described in another folder`);
        site[kind][id] = value;
      }
    for (const [id, { reaches }] of Object.entries(own.indicators ?? {}))
      if (reaches && !LEVELS.includes(reaches)) fail(`${id} reaches "${reaches}"`);
    for (const entry of own.search ?? []) {
      only(entry, "search", "search");
      for (const word of entry.words) {
        if (words.has(word)) fail(`"${word}" is already a search word of ${words.get(word)}`);
        words.set(word, folder);
      }
      site.search.push(entry);
    }
  }
  return site;
}

/** The ids whose entry has a flag set, such as every indicator with `ownView`. */
export const idsWith = (entries, flag) =>
  Object.keys(entries).filter((id) => entries[id][flag]);

/** Indicators no generic accessor may show, as heldIds in lib/registry.ts. */
export const heldIds = (entries) =>
  Object.keys(entries).filter((id) => entries[id].ownView || entries[id].page === false);

function modules(name, extension, type) {
  const folders = fs
    .readdirSync(path.join(WEB, "datasets"))
    .sort()
    .filter((f) => fs.existsSync(path.join(WEB, "datasets", f, `${name}.${extension}`)));
  return [
    "// Written by scripts/build-registry.mjs from web/datasets/. Do not edit.",
    `import type { ${type} } from "@/lib/registry";`,
    ...folders.map((f, i) => `import * as d${i} from "@/datasets/${f}/${name}";`),
    "",
    `const all: ${type}[] = [${folders.map((_, i) => `d${i}`).join(", ")}];`,
    "export default all;",
    "",
  ].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { search, ...site } = readSite();
  const out = path.join(WEB, "generated");
  fs.mkdirSync(out, { recursive: true });
  // The search words ship to the browser, so they travel without the rest.
  fs.writeFileSync(path.join(out, "site.json"), JSON.stringify(site));
  fs.writeFileSync(
    path.join(out, "aliases.json"),
    JSON.stringify(search.map((s) => [s.words, s.pages])),
  );
  fs.writeFileSync(
    path.join(out, "place-data.ts"),
    modules("data", "ts", "DatasetPlaceData"),
  );
  fs.writeFileSync(
    path.join(out, "sections.ts"),
    modules("sections", "tsx", "DatasetSections"),
  );
  console.log(
    `registry: ${Object.keys(site.datasets).length} datasets, ${search.length} sets of search words`,
  );
}
