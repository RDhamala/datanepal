# DataNepal

Nepal's public data, centralized: one platform for ingesting, conforming, and
publishing national datasets.

Nepal's public statistics are scattered across government sites that each use
their own geography codes, formats, and update cadences — so questions that
span two datasets are far harder to answer than they should be. This project
conforms them against a shared geographic spine and publishes the result as
open, documented data on the site. The site offers no file downloads.

## Status

**[datanepal.org](https://datanepal.org)** · [Release checks and rollback](docs/production-release.md)

The static build covers Nepal, 7 provinces, 77 districts and 753 local governments.
Indicator availability and history depend on the observations for each place.

| Dataset | Status |
|---|---|
| Administrative geography | **live** — 753 local units, 77 districts, 7 provinces |
| Population (COD-PS) | **live** — country/province/district, by sex and age band |
| Protected areas | **live** — 22 national parks and reserves |
| Voter roll aggregates | not used — source disallows crawling, see below |
| Palika-level population | NSO census household residents, excluding institutions |
| Economic indicators (NRB) | National series, including fiscal-year inflation |

### How it deploys

```
GitHub Actions    main -> make data -> tests + site checks -> live branch
Cloudflare Pages  watches live -> npm run build in web/ -> datanepal.org
```

Main holds what cannot be derived: the code, a copy of each source and the
history of every figure. `make data` builds `publish/dist` from those, offline,
in about a minute, so it is not stored here. The `live` branch carries it, so
Pages builds with Node alone. See
[ADR-0021](docs/adr/0021-published-data-is-built-after-merging.md). No deploy credentials live in this repo.

## Design

```
sources → ingestion (dlt) → warehouse (DuckDB) → transform (dbt) → publish (static Parquet/JSON)
```

Four decisions shape everything else:

**Aggregates only, never individual records.** This platform does not ingest,
store, or publish personal data. The voter roll connector fetches counts, not
voters. This is a hard constraint, not a default — see [Personal data](#personal-data).

**Geography is the spine.** Every dataset joins to one canonical
province/district/palika table. Nepali sources key geography inconsistently, and
the 2017 federal restructuring rewrote local boundaries, so conforming once is
what makes cross-dataset questions answerable.

**No API server.** Published data is static Parquet and JSON on a CDN, queried
client-side with DuckDB-WASM. Nepal's aggregate data is tens of megabytes —
small enough to ship to the browser. Nothing to operate, nothing to attack,
nothing to fall over.

**Provenance is mandatory.** Every published table needs a catalog entry stating
source, licence, vintage, and caveats. `publish/export.py` refuses to publish a
table without one. Data nobody can cite is data nobody should trust.

## Layout

```
ingestion/       dlt connectors, one module per source
transform/       dbt project (staging → intermediate → marts)
publish/         export marts to static Parquet/JSON
catalog/         dataset provenance metadata + JSON schema
tests/           catalog validation
```

## Quick start

Requires Python 3.12 and [uv](https://docs.astral.sh/uv/).

```bash
uv sync --locked --extra dev --python 3.12
cd transform && ../.venv/bin/dbt deps && cd ..

# Ingest geography (one licensed 243KB download from HDX)
.venv/bin/python -m ingestion.run --source hdx_admin

# Build and test
cd transform && ../.venv/bin/dbt build --profiles-dir . && cd ..

# Publish to publish/dist/
.venv/bin/python -m publish.export
```

Or just `make setup && make data`, which builds the published data from the
committed source copies without fetching anything. The site needs it: run it
once before `npm run dev` or `npm test` in `web/`.

## Join keys

Everything keys on **OCHA P-codes**, which are hierarchical and positional:

```
NP 03 27 1 01
│  │  │  │  └─ sequence within district
│  │  │  └──── local unit type (1 metro, 2 sub-metro, 3 municipality,
│  │  │                        4 rural municipality, 5 protected area)
│  │  └─────── district
│  └────────── province
└───────────── country
```

A child's code is prefixed by its parent's, so hierarchy joins are substring
operations rather than lookups. The type digit classifies authoritatively,
which avoids matching on Nepali name suffixes — those nest as substrings
(`उपमहानगरपालिका` contains `महानगरपालिका`) and misclassify silently.

Nepal has no universal local-unit identifier, so other sources reach this
spine through **crosswalk tables**, never by name matching. English/Nepali
transliteration is not standardised and will not join reliably. Crosswalks are
built by matching on (district, normalised name), then geometry via
point-in-polygon, then hand-verifying the residue — and are tested for being
1:1 and total.

## A note on the Election Commission

An earlier connector scraped `voterlist.election.gov.np`. That source is not
used, for two reasons:

- Its `robots.txt` is `Disallow: /` for all agents, and the application sets
  `noindex, nofollow, noarchive`. It asks automated clients to stay away.
- Nepal's Privacy Act 2075 (2018) names voter identity card details as
  protected personal information.

The connector has been deleted. Keeping a working scraper for a site that
forbids crawling is a liability regardless of intent — git history preserves it
if anyone ever needs to see how that application was structured.

## Adding a dataset

1. Write a dlt connector in `ingestion/sources/<name>.py`, defining `<name>_source`
2. Declare the raw tables in `transform/models/staging/sources/raw_<name>.yml`
3. Add a staging model — rename, type, trim; no joins
4. Join it to the spine by P-code or a tested crosswalk
5. Write its observations as `transform/models/intermediate/observations/obs_<name>.sql`
   and its indicators, dimensions and units in `catalog/registry/<folder>/`
6. Add tests, and `catalog/sources/<dataset>.yml` — the export will reject it otherwise

Step 4 is the one that matters. A dataset that doesn't conform to the spine
can't be joined against anything, which defeats the point of centralizing it.

## Personal data

This platform publishes aggregates. It does not publish personal data.

That constraint exists for a concrete reason. The predecessor project served an
unauthenticated endpoint returning names, voter ID numbers, ages, and parents'
and spouses' names for any municipality in Nepal — the full national roll,
enumerable by anyone. It has been removed.

Practical consequences for contributors:

- Connectors fetch counts, not records. Do not add row-level extraction.
- `.gitignore` blocks voter-roll files. Do not commit source data with personal
  information, even temporarily — git history is forever.
- Every catalog entry asserts `contains_personal_data: false`, and the schema
  requires it to be false. It's an explicit statement, not an assumption.
- If a source only offers row-level data, aggregate it at ingestion and discard
  the rows. Aggregation belongs before storage, not after.

## Network-restricted environments

Behind a TLS-inspecting corporate proxy, some tooling needs help:

```bash
export UV_NATIVE_TLS=1                                    # uv uses the system trust store
export REQUESTS_CA_BUNDLE=/path/to/corporate-ca-bundle.pem  # dbt deps
```

DuckDB's `httpfs` and `spatial` extensions download on first use and will fail
the same way; pre-install them with `duckdb -c "install httpfs; install spatial;"`
from an unrestricted network. Parquet and JSON are built in and need nothing.

## Licence

Code: MIT (see `LICENSE`).

Published data: each dataset carries its own licence in its catalog entry.
Where a source states none, it is recorded as `unknown` rather than guessed —
check the catalog before reusing.
