---
name: datanepal-ingestion
description: Use when adding a new source connector, ingesting a new dataset, modifying ingestion logic, creating or editing staging/intermediate/marts dbt models, updating a catalog entry for a source or table, or handling schema drift from an upstream source. Owns the source-to-canonical pipeline; for reconciling a source's geographic identifiers to the spine see datanepal-geography, for what to test see datanepal-data-quality, for whether a source is worth ingesting see datanepal-source-research (do that first).
---

# DataNepal ingestion

Full pipeline and layer rules: [`docs/architecture.md`](../../../docs/architecture.md)
§§2–4, and the "Adding a dataset" checklist in
[`CLAUDE.md`](../../../CLAUDE.md). This skill is the distilled, opinionated
version — read those for the reasoning behind each rule.

## Pipeline (don't skip a layer)

```
SOURCE → ingestion/sources/*.py (dlt) → raw_* tables → staging/ (view, rename+type+trim, no joins)
       → intermediate/ (canonical shape, conformance, crosswalks) → marts/ (public contract) → catalog + export
```

**A dataset adds files; it should not need to edit shared ones**
([ADR-0022](../../../docs/adr/0022-a-dataset-owns-its-files.md)). Two dataset
branches that each append to the same list always conflict. If you are about to
add a line at the end of a file every dataset has a line in, look for the
per-dataset place first.

1. Connector in `ingestion/sources/<name>.py`, defining `<name>_source`;
   `ingestion/run.py` finds it by that name
2. Declare its raw tables in `transform/models/staging/sources/raw_<name>.yml`
3. Staging model — rename, type, trim; **no joins here**
4. Conform to the spine — P-code, or a tested crosswalk (this is the step that
   matters: a dataset that doesn't conform can't be joined against anything,
   which defeats the point of centralising it — see `datanepal-geography`)
5. Its observations in the canonical shape, as
   `transform/models/intermediate/observations/obs_<name>.sql`; the union into
   `int_observations` is generated
6. Its indicators, dimensions, members, units, any new organisation, series
   rules, breakdowns and expected withdrawals as CSV files in
   `catalog/registry/<folder>/`. Copy the header from another folder. A second
   piece of work on an existing dataset (another census table) takes a folder
   of its own, such as `nso-nphc-2021-school`: nothing reads the folder's name.
   A key two folders both claim fails the build; what several datasets use goes
   in `_shared`. `list_order` places an indicator within its topic
7. dbt tests, and a mart if the dataset needs its own. A new crosswalk seed gets
   `transform/seeds/<seed>.yml` beside it, with `config: column_types` there
   rather than in `dbt_project.yml`
8. `catalog/sources/<dataset>.yml` for the source, naming the tables it `feeds`
   and its `raw_schemas`, and `catalog/tables/<table>.yml` for a new published
   table — the export refuses to publish without them.
   Don't type a retrieval date or time coverage into either: both are derived
   at build time in `int_dataset_provenance`. `vintage`
   is optional — set it only when the dataset has an edition year that holds
   still (a census year, a projection base year).

9. On the website, `web/datasets/<name>/site.json`: the short name for the
   sources page, `reaches` for every indicator with figures below the national
   level (tests compare it with the published rows), `page: false` for one that
   should have no page, and everyday search words. A dataset the generic charts
   cannot draw honestly sets `ownView` and brings its page and its topic and
   place sections in `sections.tsx`. The types are in `web/lib/registry.ts`

## RAW is immutable

Preserve the original file/response, URL, retrieval timestamp, and source
metadata exactly as received. **Never manually "clean" a raw file.** Cleaning,
renaming, typing all happen in staging, where they're versioned and reviewable —
not by hand-editing what was actually received from the source.

## Validate shape at the boundary, not downstream

Every connector asserts against an **externally known expectation** before
yielding, because internal consistency alone has already produced a confidently
wrong dataset once on this project: the COD-PS top age band was spelled
`80Plus`, the ingest regex expected `80PL`, and 262,948 people over 80 were
silently dropped — place counts and the province/district hierarchy still
reconciled perfectly, because every file was missing the same cohort. It was
only caught by rendering the pyramid and counting the bars.

Concretely, existing connectors assert: `hdx_admin` → exactly 7 provinces, 77
districts, 753 local units; `hdx_population` → 54 measures per place;
`worldbank` → a minimum observation count; `wikidata_names` → a minimum row
count against the SPARQL result. A new connector needs its own version of this —
**a number derived from what the source is known to actually contain**, not from
what happened to load this time.

**A partial load is the failure mode to fear most**, because it raises no error
and produces no obviously-wrong row count — it just quietly under-reports, and
so does every figure derived from it.

## Source-specific mess stays inside the source boundary

Messy, source-specific logic is fine inside a connector or its staging model.
The actual requirement: **that mess must converge onto the stable canonical
contract** (the observation model in `docs/architecture.md` §4) by the time it
reaches `intermediate/`. Don't expect every dataset to need exactly one
connector and one crosswalk — some need none (already P-coded), some need a
real crosswalk, and the NSO census needed a fully-reasoned name-matching
exception (owned by `datanepal-geography`).

## Determinism and idempotence

Transformations should be reproducible and safe to re-run. The revision system
depends on this: **only a change in `value_numeric`, `value_text`, or `status`
creates a new revision row.** Re-running the pipeline against unchanged source
data must produce zero new revisions — if it doesn't, something in the pipeline
isn't actually deterministic, and history fills with noise instead of signal.

## Schema drift

Detect meaningful upstream changes and **fail loudly**, don't silently
reinterpret a changed column, unit, or code. If a source changes shape, that's a
test failure, not a quiet remap.

Make the failure say what changed. Look columns up by name and raise naming
the missing ones (`hdx_admin._index`), and validate identifiers per row
against their known pattern (`hdx_admin.legacy_pcode`) — a moved column loads
without error and joins nothing. When OCHA moved P-codes from `admN_pcode` to
`admN_srcid` on 2026-12-08, that is what turned a silent zero-join into a
one-line error. When fixing drift, download the new upstream file and read it
first; follow the data to its new place and keep every count assertion.
Relaxing a guard until the error stops is the wrong fix. Diagnosing the
resulting refresh failure: `datanepal-refresh`.

## Licensing gate

Don't ingest and publish anything whose `rights_review_status` hasn't cleared
review (see `datanepal-source-research` for the fields). Licence precedence
across sources feeding one table is mechanical and enforced —
`cc0-1.0 < cc-by-4.0 < cc-by-igo-3.0 < gov-open < cc-by-sa-4.0 < odbl-1.0 <
unknown` — the most restrictive wins, automatically, at export. `unknown` is a
real, legitimate value when a source states no licence; never guess one to fill
the field.

## Testing

Every new connector/model needs its own shape, null, uniqueness, and
referential-integrity tests, plus source-specific invariants (see the
`80Plus`/`80PL` example above for why "it built successfully" isn't enough).
Full testing philosophy and what's already enforced: `datanepal-data-quality`.

## Network access goes through `ingestion/http.py`

Never call `httpx` directly from a connector. `ingestion/http.py` gives every
request the project's honest User-Agent, the corporate-proxy TLS handling
(`verify()`, honouring `REQUESTS_CA_BUNDLE` — `httpx` ignores it by default),
and retry with backoff for transient faults:

| Helper | Use for |
|---|---|
| `http.get(url, what=...)` | a plain response |
| `http.get_json(url, what=...)` | JSON; parses inside the retry, so a truncated body retries |
| `http.get_archive(url, what=...)` | a zip; checks it opens inside the retry (`BadZipFile` was the 2026-11-03 refresh failure) |
| `http.client_get(client, url, what=...)` | sources that need a session (cookies, CSRF) |
| `http.fetch(send, what=...)` | anything else: wrap the request in `send()` |

`what=` is the human description that appears in a failure. A new kind of
transient fault belongs in `_is_transient`, not in a retry loop inside one
connector. Resolve download URLs from the publisher's metadata API (HDX
`package_show`) rather than hard-coding them — they embed revision ids.

## dbt traps in this project

- **Seeds are named `seed_<name>`** where a mart has the same name. A seed and
  model sharing a name made every generic test on the mart compile against the
  seed (71 tests, until PR 20), and made partial parsing report false cycles.
  Never add a seed whose name matches a model.
- **`/*` inside a SQL block comment** (e.g. writing `catalog/sources/*.yml`)
  opens a nested comment in DuckDB: "unterminated /* comment".
- **Changing a seed's columns** needs `dbt seed --full-refresh --select <seed>`
  locally, and removal of any `+column_types` entry for a dropped column in
  `dbt_project.yml`. CI builds from scratch and is unaffected.
- **dlt metadata is queryable.** Each `raw_*` schema has `_dlt_loads`; declare
  it in the source's own `staging/sources/` file rather than hard-coding schema names in SQL.

## Reference

[`references/pipeline-conventions.md`](references/pipeline-conventions.md) — the
canonical observation model fields and what each one is for, for when you're
deciding how a new dataset maps onto it.
