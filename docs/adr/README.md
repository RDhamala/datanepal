# Architecture Decision Records

One record per decision that would be expensive to reverse. Used selectively:
routine choices belong in code comments, not here.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-static-first-deployment.md) | Static-first deployment, no application server | Accepted |
| [0002](0002-canonical-geography-identity.md) | Canonical place identity is a DataNepal surrogate, not a P-code | Accepted |
| [0003](0003-canonical-observation-model.md) | One observation model with extensible dimensions | Accepted |
| [0004](0004-revision-history.md) | Append-only revision history in a committed file | Accepted |
| [0005](0005-duckdb-as-warehouse.md) | DuckDB as the analytical warehouse | Accepted |
| [0006](0006-provenance-enforcement.md) | Provenance enforced at the publication boundary | Accepted |
| [0007](0007-licensing-boundaries.md) | Licence computed per table; share-alike is a tested boundary | Accepted |
| [0008](0008-temporal-place-identity.md) | Places are valid over an interval; successions are data | Accepted |
| [0009](0009-robots-txt-and-data-apis.md) | `robots.txt` governs crawling, not documented data APIs | Accepted |
| [0010](0010-elected-members-names-are-public-office-facts.md) | An elected member's name is a public-office fact; nothing else about a candidate is published | Accepted |
| [0011](0011-budget-allocations-and-fiscal-years.md) | A budget allocation is a status, and a fiscal year is cited data | Accepted |
| [0012](0012-nepali-mode.md) | Nepali is a parallel static site under `/ne/`, and nothing in it is guessed | Superseded by [0014](0014-english-only.md) |
| [0013](0013-per-topic-accent-colour.md) | Each topic has one accent colour, held as a second channel to the palette gate | Superseded by [0016](0016-one-chart-blue.md) |
| [0014](0014-english-only.md) | The site is English, with Nepali names; the Nepali edition is withdrawn | Accepted |
| [0015](0015-ward-identity-and-storage.md) | A ward is its local unit and a number; ward figures live in their own table | Accepted |
| [0016](0016-one-chart-blue.md) | Every topic's charts share one blue; per-topic accents are withdrawn | Accepted |
| [0017](0017-uncertainty-beside-the-observation.md) | An estimate's uncertainty is a side table, and is always shown with it | Accepted |
| [0018](0018-disaster-records-by-place.md) | Disaster records are shown only where and when they can be placed | Accepted |
| [0019](0019-gridded-measurements-on-todays-boundaries.md) | A gridded measurement may be averaged over today's boundary for years before it existed | Accepted |
| [0020](0020-a-market-is-a-place-inside-a-local-unit.md) | A market is a place inside a local unit; its prices are never lent to another place | Accepted |
| [0021](0021-published-data-is-built-after-merging.md) | Published data is built from main onto its own branch; history is one file per indicator | Accepted |
| [0022](0022-a-dataset-owns-its-files.md) | A dataset owns its files; the shared lists are generated from them | Accepted |
| [0023](0023-nepali-months-and-fiscal-year-to-date.md) | Nepali months come from a checked calendar table, and the fiscal year so far is a period type | Accepted |
| [0024](0024-land-cover-is-counted-inside-our-own-boundaries.md) | Land cover is counted inside our own boundaries, and every figure is an estimate | Proposed |
