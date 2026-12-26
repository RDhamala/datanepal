# Architecture

The system as built, last checked against the code on 25 December 2026.
Decisions expensive to reverse have their own records in [`docs/adr/`](adr/).

---

## 1. System overview

```
SOURCES        NSO · CEHRD · OCHA · WFP · MoF · FCGO · MoHP · MoCTCA · NRB
               Customs · ADB · ECN · BIPAD · Wikidata · World Bank
                                  │
INGESTION      dlt, one connector per source
(Python)       validates shape at the boundary; fails on a changed source
                                  │
               one raw_<name> schema per connector
                                  │
WAREHOUSE      staging/        rename, type, trim. One model per source table.
(DuckDB)       intermediate/   canonical model: places, identifiers, observations
               marts/          the public contract
                                  │
               dbt tests. A failure stops the build; nothing ships.
                                  │
REVISIONS      publish/revisions.py folds the build into an append-only
               history committed to git, one file per indicator
                                  │
PUBLISH        publish/dist/*.parquet + *.json + manifest.json
               export refuses any table without a catalog entry
               each table's licence computed from its sources
                                  │
SITE           Next.js static export, reads Parquet at build time
                                  │
DEPLOY         Cloudflare Pages builds web/ from the live branch → datanepal.org
```

The warehouse is a build artefact, rebuilt from scratch every run. The two
pieces of persistent state are both committed to git:
`ingestion/snapshots/raw/` (a copy of each source) and `history/` (revision
history). `publish/dist/` is built from them and the code.
That is what gives the data a version history without operating a database.

---

## 2. Ingestion

One module per source in `ingestion/sources/`, defining `<name>_source`.
`ingestion/run.py` finds it by that name. A dataset adds files and edits no
shared list ([ADR-0022](adr/0022-a-dataset-owns-its-files.md)).

A live run also records what each source sent in `ingestion/snapshots/raw/`.
CI builds from those copies without the network, and the monthly refresh falls
back to one when its source is down.

Every connector validates the shape of what it received before yielding. For example:

- `hdx_admin` asserts 7 provinces, 77 districts, 753 local units
- `hdx_population` asserts 54 measures per place
- `worldbank` asserts a minimum observation count across indicators
- `wikidata_names` asserts a minimum row count against truncated SPARQL results

These exist because of a specific failure. The COD-PS top age band is spelled
`80Plus`; the ingest regex expected `80PL`, so 262,948 people over 80 were
dropped. Place counts were correct. The national/province/district hierarchy
still reconciled, because every file was missing the same cohort. **Every
consistency check passed.** It was caught by rendering a chart and counting the
bars.

The lesson, encoded: assert against **externally known expectations**, not
internal agreement. Internal consistency is satisfied by uniformly wrong data.

Every request goes through `ingestion/http.py`, which names the crawler
honestly, retries faults that pass, and honours `REQUESTS_CA_BUNDLE` and
`SSL_CERT_FILE`, which `httpx` ignores by default.

---

## 3. Warehouse layers

| Layer | Materialisation | Rule |
|---|---|---|
| `staging/` | view | One model per source table. Rename, type, trim. **No joins.** |
| `intermediate/` | table | Canonical model. Conformance, crosswalks, the fact table. |
| `marts/` | table | Public contract. Everything here is exported. |

`topics` and `licences` are seeds in git. The seeds for indicators, units,
dimensions, dimension members, organisations, datasets and table sources are
**generated** from `catalog/` by `catalog/sync_seeds.py`, so provenance has one
source of truth. So is the union of every `obs_<name>` model into
`int_observations`.
Provenance that drifts is worse than provenance that is absent, because it looks
authoritative.

---

## 4. Canonical observation model

See [ADR-0003](adr/0003-canonical-observation-model.md).

```
observations
  observation_id    deterministic hash of the natural key
  dataset_id        → datasets      (provenance and licence)
  indicator_id      → indicators    (meaning, unit policy, additivity)
  place_id          → places        NULLABLE
  period_start      date
  period_end        date
  period_type       year | fiscal_year | fiscal_year_to_date | season | quarter
                    | month | week | day | instant | multi_year
  value_numeric     nullable
  value_text        nullable
  unit_id           → units         (includes currency and price basis)
  status            actual | provisional | estimate | projection | forecast
                    | suppressed | not_collected
  dimension_key     canonical fingerprint of the dimension set

observation_dimensions
  observation_id · dimension_id · member_id     → dimension_members
```

**Dimensions are data, not columns.** The previous schema carried `sex` and
`age_band` as real columns, which worked for population and failed for budgets
(ministry, economic classification), elections (candidate, party), commodity
prices (commodity, variety), and school counts (level, management). A new
dataset adds rows to `dimension_members`; it never adds columns here.

**`dimension_key`** is a sorted fingerprint like `age_band=all|sex=female`, or
`none`. It exists so duplicate detection and page-level filtering need no join —
the checks most likely to be needed and least affordable to make expensive.

**`place_id` is nullable** because not every measurement is geographic.

**`period_start`/`period_end` are dates.** An integer year cannot express
monthly inflation, a Nepali fiscal year (mid-July to mid-July, spanning two
Gregorian years), or a weekly commodity price.

**Currency and price basis live in the unit.** `usd_current` and
`usd_constant_2015` are different units, not one unit with a modifier — so they
cannot be silently compared.

**`status` distinguishes** a suppressed value from a zero from an unobserved
one. A NULL with `status = 'suppressed'` is information; a NULL with
`status = 'actual'` is a bug, and a test fails on it.

**`is_additive` on indicators** is the guard against the most common way to
produce a confidently wrong number: summing a rate, or unweighted-averaging a
per-capita figure across places.

### Validated against eight dataset shapes

| Dataset type | Representable | How |
|---|---|---|
| Local-level census population | yes | ward places, `sex`/`age_band` dimensions |
| National monthly inflation | yes | `period_type = month`, no dimensions, `percent` |
| Remittance inflows | yes | `usd_current` unit; a `npr_current` variant exists |
| Federal budget by category | yes | hierarchical `budget_category` members, `fiscal_year` |
| Election candidate results | yes | constituency places, `candidate`/`party` dimensions, `value_text` for a winning party |
| School counts by type | yes | `level`/`management` dimensions |
| Health facility counts | yes | `facility_type`/`ownership` dimensions |
| Commodity prices over time | loaded | `market` places, a `food` dimension, one unit per food, monthly periods ([ADR-0020](adr/0020-a-market-is-a-place-inside-a-local-unit.md)) |

All but the federal budget by category are now loaded. Province spending by
function is the nearest to it. Nepali months and the fiscal year so far follow
[ADR-0023](adr/0023-nepali-months-and-fiscal-year-to-date.md).

**Ward figures are the one exception to a single fact table.** They sit in
`ward_observations`, with the same keys, because every build worker loads
`observations` whole ([ADR-0015](adr/0015-ward-identity-and-storage.md)). An
estimate's likely range sits beside it in `observation_intervals`
([ADR-0017](adr/0017-uncertainty-beside-the-observation.md)).

---

## 5. Geography model

See [ADR-0002](adr/0002-canonical-geography-identity.md).

```
places
  place_id                DataNepal surrogate, 'pl_' + hash
  place_type              country | province | district | metropolitan
                          | sub_metropolitan | municipality | rural_municipality
                          | ward | protected_area | electoral_constituency | market
  admin_level             0-3, null for non-administrative types
  name_en · name_ne       primary names; NULL means no verified name
  slug                    unique within a parent, for URLs
  parent_place_id         EXPLICIT key
  area_sqkm · center_lat · center_lon
  valid_from · valid_to · is_current · superseded_by_place_id
  dataset_id

place_identifiers
  place_id · id_system · id_value · is_authoritative · valid_from · valid_to
  unique on (id_system, id_value)
```

**P-codes are a source identifier, not identity.** They are excellent — OCHA
maintains them, they are hierarchical, and the type digit classifies
authoritatively. They are also someone else's namespace. `place_id` is a
DataNepal surrogate; P-codes, Wikidata QIDs, ISO codes, Election Commission and
budget codes all live in `place_identifiers`.

**Parents are explicit keys, not P-code substrings.** Substring nesting is a
real property of P-codes and works for the administrative hierarchy. It cannot
express an electoral constituency, a protected area spanning districts, or a
unit merged in a boundary revision. A test asserts the hierarchy is acyclic,
because an explicit parent can contain a cycle where a substring cannot.

**Protected areas need their own URL namespace.** Four of them — Shivapuri,
Dhorpatan, Shuklaphanta, Lumbini Sanskritik — share both a name and a parent
district with a local unit. A test asserts this hazard rather than assuming it
away.

**Places are valid over an interval.** Provinces, districts and local
governments carry the date they came into being. The two districts split in
2015, Nawalparasi and Rukum, are kept as past places with an end date, and
`place_successions` links them to what replaced them. The units that existed
before 2017 are not loaded. See [ADR-0008](adr/0008-temporal-place-identity.md).

**Wards and markets are places with a parent.** A ward is its local government
and a number ([ADR-0015](adr/0015-ward-identity-and-storage.md)). A market is a
place inside a local government
([ADR-0020](adr/0020-a-market-is-a-place-inside-a-local-unit.md)). `places()` in
the site leaves both out unless asked.

**Crosswalks are a product.** `place_identifiers` is published as a first-class
table. Reconciling Nepal's incompatible geographic coding systems is among the
most valuable things here.

---

## 6. Provenance and licensing

See [ADR-0006](adr/0006-provenance-enforcement.md) and
[ADR-0007](adr/0007-licensing-boundaries.md).

The chain is technically enforced end to end:

```
published observation
  → dataset_id            (FK, tested)
  → catalog/sources/*.yml (publisher, URL, licence, methodology, edition)
  → int_dataset_provenance (retrieved, time coverage -- derived, not typed)
  → licence_id            (FK to licences, with share_alike as a boolean)
```

The dates are derived because hand-typed ones were never updated: after the
2026-12-15 refresh every source still claimed a retrieval date of 2026-08-23.
`retrieved` is the dataset's latest successful dlt load; time coverage is the
span of its observations, or the publisher's stated reference period where it
has none.

Provenance attaches to the **source dataset**, not the published table. One
source can feed several tables, and a table can draw on several sources.
`catalog/tables/*.yml` declares which sources a table uses; the export computes
the effective licence from them.

**Licence precedence is mechanical.** Where a table draws on several sources,
the most restrictive wins:

```
cc0-1.0 < cc-by-4.0 < cc-by-igo-3.0 < adb-kidb-terms < gov-open
        < nso-official-statistics < cc-by-sa-4.0 < odbl-1.0 < unknown
```

The order is `LICENCE_RANK` in `publish/export.py`. A table names every
contributing publisher in `attribution`, not only the strictest.

**Share-alike is a tested boundary.** `assert_no_licence_contamination` fails
the build if a share-alike source ever feeds a table without that table being
marked share-alike. OpenStreetMap was rejected as a Nepali-name source on
exactly these grounds — it had usable coverage, but ODbL's share-alike would
have propagated to every table it touched. That decision is now enforced rather
than remembered.

**`unknown` is a real value.** A source with no licence statement is recorded as
`unknown`, never guessed, and `unknown` is ranked as maximally restrictive.

---

## 7. Revisions

See [ADR-0004](adr/0004-revision-history.md).

Sources restate figures. The World Bank revises national accounts; UNFPA
reprojects populations; budgets move from provisional to final.

History is append-only Parquet committed to git, one file per indicator:
`history/<dataset_id>/<indicator_id>.parquet`. It is published as one table. One row per `(observation_id, revision)`.

```
revision        1 on first sighting, incremented when value or status changes
first_seen_at   when DataNepal first published this revision
published_at    the publisher's own vintage date, where supplied
superseded_at   set on the previous revision when a new one arrives
is_current      exactly one true row per observation_id (tested)
```

Only a change in `value_numeric`, `value_text`, or `status` creates a revision.
Republishing an unchanged value does nothing, so re-running the pipeline is
idempotent — otherwise history fills with noise and stops being readable.

A change in unit or period is a *different observation*, not a revision of this
one, and gets its own `observation_id`.

`tests/test_revisions.py` covers first load, repeated runs, a changed value, a
changed status and the single current revision.

---

## 8. Publishing

`publish/export.py` writes one Parquet per mart, JSON for tables under 20,000
rows, and a `manifest.json` describing the set: each table's title, grain,
sources, effective licence, share-alike flag, contributing licences, attribution,
caveats, row count, and size — plus every source dataset's full provenance.

Snappy compression, not zstd. Zstd is smaller, but several readers — including
this project's own `hyparquet` — need a plugin. For published data, readable
everywhere beats 20% smaller.

`publish/dist/` is not committed to main. CI builds it with `make data` and
puts it on the `live` branch, which lets Cloudflare Pages build the site with
Node alone. [ADR-0021](adr/0021-published-data-is-built-after-merging.md).

---

## 9. Frontend

Next.js static export. Every page generated at build time; no server, no runtime
data fetching.

Reads **Parquet**, not JSON — JSON was fine at 4,590 observations and breaks at
ward scale. Two normalisations happen once at the read boundary, both guarding
silent failures:

- Parquet `BIGINT` arrives as JavaScript `BigInt` and throws on contact with a
  number.
- Parquet `DATE` arrives as a `Date` at UTC midnight, which in any negative-UTC
  offset renders as the *previous day*. `1965-01-01` becomes
  `Dec 31 1964 18:00 GMT-0600`, so `.getFullYear()` returns 1964. Every year in
  every time series would be off by one, only west of Greenwich, with no error.

URLs are hierarchical (`/np/bagmati/kathmandu/`) because it is required for
correctness: 22 local-unit names are shared across districts, so slugs are
unique only within a parent.

Population is never presented as a census count when it is a projection. The
`status` field drives that, and it is not cosmetic.

Each dataset describes itself to the site in `web/datasets/<name>/`: its name,
how deep its indicators reach, its search words, and any page or section of its
own. [Charts and maps](visualization.md) covers the drawing, and
[the website guide](../web/README.md) the rest.

---

## 10. Testing

| Suite | What it checks | Runs |
|---|---|---|
| dbt | The figures: counts, sums, joins, licences | `make build` |
| Python | Connectors, export, history and the release index | `pytest` |
| TypeScript | What the site reads, and what it says about it | `vitest` |
| Built site | Page set, sitemap, language tags, touch targets, page weight | after `npm run build` |

Architectural invariants enforced:

- every observation resolves to a valid indicator, unit, dataset, and place
- no duplicate observations on the natural key
- every dimension member used is declared (`assert_dimension_members_are_declared`)
- identifiers unique within their system, never globally
- the place hierarchy is acyclic (`assert_place_hierarchy_is_acyclic`)
- values are present or their absence is explained (`assert_observation_values_are_explained`)
- non-additive units are not attached to additive indicators
- no share-alike licence contamination
- province and district population sums reconcile to the national total
- publication fails for an undocumented table
- revisions never silently replace a prior record

---

## 11. Current limits

- **Few series reach back before 2017 locally.** The local governments date
  from that year, and earlier units are not mapped to them. The 2011 census
  comparison uses NSO's own tables for today's places.
- **The poverty gap, poverty severity and farm population are held.** They are
  loaded for review only. See [the notes](nso-estimates.md).
- **UNFPA's 2023 population projections are kept off pages.** They imply growth
  the census rules out.
- **`gov-open` is an inference.** A government source that states no licence is
  treated as reusable with attribution. That has not been confirmed with each
  publisher.
- **Three local governments and some wards have no verified Nepali name.** They
  are left blank, never transliterated.

---

## 12. Scaling: static architecture

See [ADR-0001](adr/0001-static-first-deployment.md).

Sizes on 25 December 2026: about 890,000 observations, 960,000 ward figures,
971 pages and an export of under 70 MB.

| What grows | First real limit | Why |
|---|---|---|
| Observations | About 2.5 million | A trial build ran out of memory: every worker loads the table whole |
| Files in a deployment | 20,000 | Cloudflare Pages' limit on the free plan. A page for each ward would use most of it |
| Builds | 500 a month | Cloudflare Pages' free plan. One runs for each merge that changes the site |
| One export file | 100 MB | GitHub refuses a larger one on the `live` branch |

What to do, in the order the limits are likely to arrive:

1. **Build memory.** Split `observations` by dataset or level so a page reads
   only what it needs, as wards already do.
2. **Deployment files or export size.** Move the data to object storage and keep
   the manifest in git.
3. **Questions the pages cannot answer ahead of time.** Query the Parquet in the
   browser first. Run a service only if that is not enough.

A database never becomes the source of truth: the warehouse stays a build
artefact. **Remain as simple as possible for as long as possible.**

---

## 13. Versions

`uv.lock` and `web/package-lock.json` are the record. These are the choices
behind them.

| Component | Held at | Why |
|---|---|---|
| Python | 3.12 | 3.14 breaks dbt |
| dbt-core | below 1.10 | Later versions change how test properties are handled, and the project has not been tested on them |
| DuckDB | below 2 | 2.0 turned an old lambda syntax into an error and broke a refresh. The models are fixed; the major version is still raised on purpose |
| Node | 22 | What CI and Cloudflare use |
| Next.js | 15 | Static export is stable, and nothing here needs 16 yet |
| ESLint | 8 | Its support has ended. Moving to 9 means moving Next.js to 16 with it |

See [ADR-0005](adr/0005-duckdb-as-warehouse.md) for the choice of DuckDB.
