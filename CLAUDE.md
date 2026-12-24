# CLAUDE.md

Instructions for working on this project. These are constraints, not
preferences — several were learned the expensive way.

## What this is

A platform that ingests Nepal's public datasets, conforms them to a shared
geographic spine, and publishes them as open, documented data. The site offers
no file downloads: figures are read on its pages, and each source links to its
publisher.
Live at [datanepal.org](https://datanepal.org).

```
sources → ingestion (dlt) → warehouse (DuckDB) → transform (dbt) → publish (static) → web (Next.js)
```

## Project Skills

Fifteen Skills under `.claude/skills/` encode what's specific and repeatable
about this project — not things Claude already knows (React, dbt, SQL). Use
the relevant one(s) rather than re-deriving these rules from scratch:

| Skill | Owns |
|---|---|
| `datanepal-ui` | Interface chrome: layout, typography, cards, bilingual presentation, provenance display |
| `datanepal-dataviz` | Chart-type choice, chart mechanics, colour roles, maps-as-visualization |
| `datanepal-visual-review` | Browser-based visual QA — required after any UI/chart/map change, before calling it done |
| `datanepal-accessibility` | Keyboard operability, screen-reader semantics, bilingual `lang`, and the data table behind every chart |
| `datanepal-place-page` | Information architecture of Nepal/province/district/local-government pages |
| `datanepal-topic-page` | Information architecture of topic hub pages |
| `datanepal-source-research` | Evaluating a candidate Nepal dataset before ingestion |
| `datanepal-ingestion` | Building the source-to-canonical pipeline for a new dataset |
| `datanepal-geography` | Canonical place identity, crosswalks, P-code/geography rules |
| `datanepal-data-quality` | What to test, and the publication gate |
| `datanepal-build-publish` | Running the pipeline, and keeping `publish/dist` honest |
| `datanepal-refresh` | The pipeline in GitHub Actions: the monthly refresh, CI, diagnosing a failed run, reviewing a refresh PR |
| `datanepal-web-data` | The build-time data layer: `web/lib/data.ts` and what it hands the pages |
| `datanepal-adr` | Writing a decision record, and whether a decision earns one |
| `datanepal-commits` | Commit and PR messages in this repo's voice |

Frontend work always pairs a build skill with `datanepal-visual-review` — code
that passes CI is not the same as a page that looks right — and with
`datanepal-accessibility` whenever the change adds a chart, map, table or
control, since a page that looks right can still be unreachable by keyboard.
Ingestion work always
pairs `datanepal-ingestion` with `datanepal-data-quality`, and with
`datanepal-geography` whenever a new source's identifiers need to join the
spine. Anything that changes `transform/`, `ingestion/` or `catalog/` ends in
`datanepal-build-publish`, because an unexported change is invisible to both
the site and its tests. A failed or missing monthly refresh, and anything in
`.github/workflows/`, is `datanepal-refresh`. See each Skill's frontmatter for
exactly when it should trigger.

## Hard constraints

**Never ingest, store, or publish personal data.** This platform publishes
aggregates. Nepal's Privacy Act 2075 (2018) names voter identity card details
as protected personal information. The predecessor project served an
unauthenticated endpoint returning names, voter ID numbers, and parents' and
spouses' names for any municipality in Nepal. If a source only offers row-level
data, aggregate at ingestion and discard the rows — aggregation belongs before
storage, not after. Every catalog entry must assert
`contains_personal_data: false`, and the schema requires it to be false.

**Check `robots.txt` before writing any connector.**
`voterlist.election.gov.np` is `Disallow: /` for all agents. Prefer sources
published for reuse over sources that merely happen to be reachable. Identify
the crawler honestly in the User-Agent; do not impersonate a browser.

**Never transliterate a name.** Nepali romanisation is not standardised. A
guessed name in a reference dataset that other people build on is worse than a
visible gap. Leave it NULL and let the coverage test report it.

**Provenance is mandatory.** `publish/export.py` refuses to publish a table
without a catalog entry stating source, licence, vintage, and caveats. Where a
source states no licence, record `unknown` — never guess.

**Watch licence compatibility.** The spine is CC BY-IGO and names are CC0.
OpenStreetMap is ODbL, whose share-alike terms propagate to derived databases;
it was rejected as a name source for that reason despite having usable coverage.
Check before adding a source.

## Join keys

Everything keys on **OCHA P-codes**. Positional and hierarchical:

```
NP 03 27 1 01
│  │  │  │  └─ sequence within district
│  │  │  └──── type: 1 metro · 2 sub-metro · 3 municipality
│  │  │              4 rural municipality · 5 protected area
│  │  └─────── district
│  └────────── province
└───────────── country
```

A child's code is prefixed by its parent's, so hierarchy joins are substring
operations. **Use the type digit, never Nepali name suffixes** — those nest as
substrings (`उपमहानगरपालिका` contains `महानगरपालिका`) and misclassify silently.

Type 5 is protected areas: federally administered, not local units, and
excluded from the spine. That exclusion is what makes the count 753 rather
than 775.

Sources that are not P-coded reach the spine through **crosswalk tables**,
never by fuzzy name matching. Crosswalks must be tested 1:1 and total.

One source is matched on names, and the reasoning is worth knowing before you
add another. The NSO census carries no P-codes at all — hierarchy is a sequence
column and row position — and it is the only authoritative source below district
level, so there is no alternative. It matches on **(district, base name, unit
type)**, where the type comes from the name's own suffix and is *required to
agree* with the spine's `place_type`. That reaches 751 of 753 with zero type
disagreements; the last two are an explicit two-row seed
(`transform/seeds/nso_name_fixes.csv`) with a written reason each.

What makes that acceptable is the absence of cleverness. There is no edit
distance and no phonetic matching. `assert_nso_census_join_is_total` fails the
build if any area does not resolve. Open Knowledge Nepal's boundary release was
rejected for exactly the opposite reason: no P-codes *and* an independent
romanisation disagreeing with ours on 222 of 753 units, which only a guessing
matcher could bridge.

## Testing discipline

**Consistency checks are not enough.** Everything can agree and still be
uniformly wrong. Two real examples from this codebase:

- The COD-PS top age band is spelled `80Plus`. The ingest regex expected
  `80PL`, so 262,948 people over 80 were dropped. Place counts were correct,
  and the national/province/district hierarchy still reconciled — because every
  file was missing the same cohort. It was caught by *rendering the chart and
  counting the bars*.
- The name crosswalk produced 755 rows for 753 places because Wikidata holds
  several items for some places. Caught by a uniqueness test.

So: **assert against externally known expectations**, not just internal
agreement. 7 provinces, 77 districts, 753 local units.
When a source changes shape, fail loudly at ingestion.

**A partial load is the failure mode to fear.** It raises no error and produces
no obviously wrong row count — it just quietly under-reports, and so does every
per-capita figure derived from it.

## Frontend

Static export only (`output: "export"`). No server, no runtime data fetching.

**Read Parquet, not JSON, at build time.** JSON was fine at 4,590 observations
and breaks at ward scale (6,743 wards × indicators × years).

**URLs are hierarchical** (`/np/bagmati/kathmandu/`) because it is required for
correctness: 22 local-unit names are shared across districts, and slugs are
unique only within a parent.

**Never present projections as census counts.** Both are published now: NSO's
2021 census (29,164,578, `status = 'actual'`, `period_type = 'instant'`) and
UNFPA's 2023 projections (`status = 'projection'`). Every figure carries its
status and a place profile warns when one section mixes reference periods —
dividing 2023 population by 2021 households gives 4.0 people per household
instead of 3.75, and each figure is individually correct.

**NSO's projections to 2051 are an indicator of their own**
(`projected_population`), for Nepal, provinces and districts, never later years
of `population`. They start from an adjusted 2021 population, so state a change
between two projections, not from the census count. UNFPA's 2023 figures imply
growth the census rules out and are held from pages.

**Local units are 753 pages, not a rounding error.** Census population and
literacy are published for every one. A partial geography load is the failure
this platform is most exposed to, so CI checks the local-government page count
is *exactly* 753 rather than at least something.

**Institutional population belongs to no local unit.** Each district reports
239,098 people nationally who live in barracks, hostels, prisons and hospitals.
It is carried as `residence_type = institutional` at district level. Local units
therefore sum to 28,925,480, not to the national total, and
`assert_census_local_units_reconcile` is what makes that an accounting identity
rather than a silent shortfall.

**Wards are places, but not in `places()`.** The 6,743 wards of the 2021 census
are in the `places` table, coded `<local P-code>:ward:<number>` because no
national ward code is published, and their figures are in `ward_observations`,
not `observations`, which every build worker loads whole
([ADR-0015](docs/adr/0015-ward-identity-and-storage.md)). `web/lib/data.ts`
leaves them out of `places()`; local government pages read them from the
per-district files `web/scripts/build-wards.mjs` writes. Every ward figure must
sum to its local government's; `assert_wards_reconcile_to_local_units` checks.

**Food prices belong to market towns, never to the place around them.** The 25
WFP markets are `market` places whose parent is the local unit containing them,
matched by coordinates into `transform/seeds/wfp_market_crosswalk.csv`
([ADR-0020](docs/adr/0020-a-market-is-a-place-inside-a-local-unit.md)).
`places()` leaves them out. A place with no priced town shows no price, and the
median across towns is "the middle price", never a national average.

**The Devanagari face is committed, not fetched.** `web/public/fonts/` holds
three WOFF2 subsets of Noto Sans Devanagari with their OFL licence and a
provenance note, declared as `@font-face` in `app/globals.css`. This used to be
`next/font/google`, which self-hosts the *delivered* file but fetches it from
Google during `next build` — so every deploy depended on fonts.googleapis.com,
and on 2026-10-03 a CI build failed when Google rate-limited the runner. Do not
reintroduce `next/font/google`: a build-time network dependency that fails
intermittently and only in CI is worse than the 160 KB it saves from the repo.

**Run `npm run palette` before changing any colour**, rather than reasoning
about contrast. `web/scripts/check-palette.mjs` checks categorical slots for
CVD separation, sequential ramps for lightness monotonicity, and grouping tints
for label contrast. It is wired into `npm run check`, and it has already caught
a blue-on-blue pair that landed on the Bagmati/Gandaki border.

**Every page is in the sitemap, and the sitemap is checked against the
output.** 838 place pages have almost no inbound links -- a rural municipality
in Humla is four clicks from the homepage and nowhere else on the web -- so
discovery by crawl alone reaches the long tail slowly or never. `app/sitemap.ts`
lists every URL with a `lastmod` taken from the revision history rather than
the build clock, because stamping every page as changed on every deploy is a
claim crawlers learn to ignore. `scripts/check-sitemap.mjs` asserts the sitemap
and the emitted HTML are the *same set*, in both directions: a sitemap that
quietly lost the 753 is still valid XML and still passes a spot-check.

**Every page type has a weight budget.** `scripts/check-budget.mjs` (`npm
run budget`, a CI step after the build) sums what each template makes a phone
download before it can draw -- HTML, scripts, stylesheets, preloaded fonts,
gzipped -- and fails past a per-page total or 180 KB of JavaScript (220 KB on
place pages, which carry the map reader and the profile). Much of
Nepal reads this site on 3G. A budget can be raised, but in a commit that says
why; growth should be chosen, not noticed.

**Look at the rendered page.** Status codes and geometry checks do not tell you
whether something looks right. Use the Chrome DevTools MCP.

## Adding a dataset

0. Check `robots.txt`, and check whether the data is already inside a file you
   download. Local-unit geometry sat in the COD archive we had been fetching
   monthly; a crosswalk was nearly built before anyone looked.
1. Connector in `ingestion/sources/<name>.py`, defining `<name>_source`
2. Declare raw tables in `transform/models/staging/sources/raw_<name>.yml`
3. Staging model — rename, type, trim; no joins
4. Conform to the spine (P-code, or a tested crosswalk)
5. `transform/models/intermediate/observations/obs_<name>.sql`, in the canonical
   shape
6. Indicators, dimensions, units and series rules in `catalog/registry/<folder>/`
7. Tests, and `catalog/sources/<dataset>.yml`, or the export rejects it
8. `web/datasets/<name>/`: its name, how deep its indicators reach, its search
   words, and any page or section of its own

A dataset adds files and edits none of the shared lists: the seeds, the union,
the table sources and the website's lists are generated from these and are not in git
([ADR-0022](docs/adr/0022-a-dataset-owns-its-files.md)).

Step 4 is the one that matters. A dataset that does not conform to the spine
cannot be joined against anything, which defeats the point of centralising it.

## Running the pipeline

Everything is a Make target; `make help` lists them.

```
make catalog    catalog/ YAML projected into dbt seeds (build does this for you)
make ingest     every connector into the warehouse, and its fallback copy -- network, usually unnecessary
make snapshots  re-record CI's copies of the census and budget PDFs -- after editing those connectors
make data       publish/dist from the committed source copies: offline, about a minute
make build      dbt seed + run + test against the warehouse already on disk
make revisions  fold this build into append-only history
make publish    export marts to publish/dist
make all        the whole chain, live, as the monthly Action runs it
make check      ruff, catalog validation, pytest, and web/ npm run check
```

**`make build` alone is not enough to see a change.** `web/lib/data.ts` reads
`publish/dist`, not the warehouse, so vitest and `next build` both keep showing
the previous export until `make publish` runs. A data-side change verified
without it has not been verified.

**`publish/dist` is not in git.** Run `make data` once in a fresh clone, before
anything in `web/`. Commit what a dataset change adds under
`ingestion/snapshots/raw/` and `history/`, never an export; CI builds that
itself and fails if history is left out
([ADR-0021](docs/adr/0021-published-data-is-built-after-merging.md)).

## Environment notes

Behind a TLS-inspecting corporate proxy:

```bash
export UV_NATIVE_TLS=1
export REQUESTS_CA_BUNDLE=~/.certs/corporate-ca-bundle.pem
```

`httpx` ignores those variables by default. `ingestion/http.py` honours them, so
send every request in a connector through it.

Pin `dbt-core` below 1.10. Python 3.12 (3.14 breaks dbt).

## Deployment

After a merge passes its checks, CI puts main plus the export it built on the
`live` branch, and Cloudflare Pages builds `web/` from that with Node only.
Never commit to `live`: it is one generated commit, replaced each time. GitHub
Actions refreshes the source copies and history monthly. **No deploy credentials in this repo.**
