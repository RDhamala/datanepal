---
name: datanepal-build-publish
description: Use whenever a change touches transform/, ingestion/, catalog/ or seeds and you need the result to actually exist -- running make build, make publish or make all, rebuilding the warehouse, re-exporting publish/dist, debugging "my dbt model changed but the site/test still shows the old number", deciding whether a refresh needs re-ingestion, or what to commit after a data change. Also use before claiming any data-side change is verified, because web tests and next build read publish/dist and will silently pass against the previous build. Owns the pipeline run loop and the publication gate's mechanics; datanepal-ingestion owns writing the models, datanepal-data-quality owns what to assert.
---

# DataNepal build and publish

**The single most expensive mistake in this repo is editing a model and then
trusting a test that read the previous build.** `web/lib/data.ts` points at
`publish/dist/`, not at the warehouse. Change `int_places.sql`, run vitest, see
green — you have proved something about August's data. A change is not real
until it has been through `make build && make publish`.

That is not hypothetical: the ADR-0008 temporal-place work added an
`is_current` column, `places()` began filtering on it, and 21 of 55 web tests
failed with `expected [] to have a length of 77` purely because `publish/dist`
predated the model change.

## The pipeline

```
catalog ──► ingest ──► build ──► revisions ──► publish
   │           │          │          │            │
 catalog/   sources    dbt seed   append-only   publish/dist
 → seeds    → duckdb   run, test   history      parquet + json
```

Everything is a Make target; read the `Makefile` rather than reconstructing the
commands. `make all` is the whole chain and is what the monthly GitHub Action
runs; when that Action fails, or its pull request needs reviewing, see
`datanepal-refresh`.

## Starting from a clone

`publish/dist` is not in git ([ADR-0021](../../../docs/adr/0021-published-data-is-built-after-merging.md)).
`make data` builds it from the committed source copies, the code and the
history: no network, about a minute, the same rows CI publishes. Nothing in
`web/` runs without it.

## What to run, given what you changed

Pick the shortest chain that makes your change real. Re-ingesting is not free —
it hits every upstream source over the network, behind a TLS-inspecting proxy,
for data that usually has not changed.

| You changed | Run | Why |
|---|---|---|
| A dbt model, test, or macro | `make build` | Warehouse is already on disk; this re-runs and re-tests against it |
| A seed CSV | `make build` | `dbt seed` is part of the target |
| `catalog/**/*.yml` | `make build` | The target runs `catalog` first, projecting YAML into seeds |
| A connector in `ingestion/sources/` | `python -m ingestion.run --source <name> --write-snapshots`, then `make data` | Re-reads that source and records the copy CI builds from |
| Anything above, and you need the site or web tests to see it | append `&& make publish` | `publish/dist` is what `web/` reads |
| Only `web/**` | nothing here | `cd web && npm run check` |

`make data` also folds the build into append-only history, one file per
indicator under `history/`, and writes only files whose figures moved. Commit
those, with the source's copy in `ingestion/snapshots/raw/`. CI fails if the
change adds history that is not committed. A history file changing for an
indicator you did not touch is a finding: a published figure moved.

Avoid `make clean` unless you intend to re-ingest everything — it deletes the
warehouse, and rebuilding it means pulling every source again.

## Verifying, not assuming

`dbt test` passing means the assertions held. It does not mean the numbers are
right, and it does not mean `publish/dist` was regenerated. After a build that
matters, check the externally-known counts rather than internal agreement:
**7 provinces · 77 districts · 753 local units · 54 measures per place**, and
the census national total 29,164,578 against the local-unit sum 28,925,480.
See `datanepal-data-quality` for the full gate.

Two cheap confirmations that the export actually happened:

- `ls -la publish/dist/` — the mtimes should be from this run, not last month's.
- `git status history` — new figures show as new files, revised ones as
  modified files. *Nothing there after a model change that should have altered
  values is a finding, not a relief.* To compare whole tables, fetch the
  published ones with `git fetch origin live`.

Then run the side that consumes it: `cd web && npm test`.

CI builds its own export from the change, so a stale one on your disk cannot
reach the site. It can still mislead you: `manifest.json` records a
fingerprint of the code it came from (`publish/fingerprint.py`), and
`tests/test_published_manifest.py` fails locally when a model, seed, catalog
entry or connector has changed since. The fix is `make data`.

## The publication gate

`publish/export.py` enforces two things rather than documenting them, and both
surface as a refusal to publish rather than a warning:

1. **No catalog entry, no publication.** A new mart needs
   `catalog/tables/<table>.yml` with source, licence, caveats, and
   `contains_personal_data: false`. Adding the model is not the last step.
   Retrieval date and time coverage are not catalogued: they are derived from
   the warehouse (`int_dataset_provenance`), and the export refuses a source
   with no successful load.
2. **Licence is computed, never restated.** The effective licence of a table is
   derived from the sources feeding it, most restrictive winning. If a
   share-alike source ever reaches a table, the manifest says so whether or not
   anyone remembered.

The export the site uses is on the `live` branch, one generated commit that CI
replaces after each merge whose checks pass. Never commit to it by hand.

## Environment

Python 3.12 (3.14 breaks dbt) and `dbt-core` pinned below 1.10; the venv
currently holds 1.9.11 and the "update available" notice is not an invitation.
Behind the corporate proxy, connectors honour `REQUESTS_CA_BUNDLE` through
`ingestion/http.py`, because `httpx` ignores it by default, and `uv` needs
`UV_NATIVE_TLS` — these are set in `.claude/settings.local.json`.

## When a build fails

Read `references/failure-modes.md` for the recurring ones — partial loads,
schema drift, `catalog`/seed desync, and the "tests pass but dist is stale"
case above. The one worth internalising here: **a partial load raises no error
and produces no obviously wrong row count.** It under-reports quietly, and so
does every per-capita figure derived from it. That is why the counts above are
asserted rather than eyeballed.
