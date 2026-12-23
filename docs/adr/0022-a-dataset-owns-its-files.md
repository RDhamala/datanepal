# 0022. A dataset owns its files

- Status: Accepted
- Date: 2026-12-23

## Context

Every dataset added a few lines to the same files: the indicator, dimension,
member, unit and organisation seeds, the source list on `observations` and
`observation_dimensions`, the union at the bottom of `int_observations.sql`,
the raw-schema map in `int_dataset_provenance.sql`, the source declarations,
the connector list in `ingestion/run.py`, and the series rules.

Seven dataset pull requests were open or merged on 23 December 2026. Merged
against one another in pairs, they clashed in 19 to 22 hand-written files. Of
95 clashing spots, 69 were two branches each adding lines at the same place,
with nothing to decide. Building the published data after merging (ADR-0021)
removes the generated files from that list and none of these.

## Decision

Each dataset's lines live in files only it touches, and the shared lists are
put together from them:

| Was a line in | Is now |
|---|---|
| `seed_indicators`, `seed_dimensions`, `seed_dimension_members`, `seed_units`, `seed_organisations`, `expected_withdrawals`, `quality/series.csv`, the breakdowns in `quality/series.sql` | `catalog/registry/<folder>/*.csv` |
| `sources:` on each `catalog/tables/*.yml` | `feeds:` in `catalog/sources/<dataset>.yml` |
| the map in `int_dataset_provenance.sql` | `raw_schemas:` in the same file |
| `int_observations.sql` | `intermediate/observations/obs_<name>.sql` |
| `_sources.yml`, `seeds/schema.yml` | one file per raw schema, one per seed |
| `SOURCES` in `ingestion/run.py` | found by module name |
| on the website: the names on the sources page, the sets of held figures in `lib/data.ts` and two scripts, search words, the sections on topic and place pages, the indicator pages, the coverage counts in four tests | `web/datasets/<name>/site.json`, `data.ts` and `sections.tsx` |

`catalog/sync_seeds.py` writes the combined seeds and two small models, and
every build runs it first. None of its output is committed.

**A clash git cannot see is refused.** Two branches that both register the
unit `litres` now merge without a conflict, so `catalog/load.py` fails when a
key appears twice and names both files. It also refuses a row with the wrong
number of columns and a file whose name nothing reads.

**A registry folder is a piece of work, not a dataset.** The census is one
dataset that several branches extend at once. Nothing reads a folder's name, so
each addition can bring its own.

## Consequences

The published tables hold the same rows as before, compared in both directions,
and the site's 948 built pages differ in no text. Three things cost more:

- One dataset's indicators can no longer be read beside another's in one file.
  After a build, `transform/seeds/seed_indicators.csv` still shows them all.
- `dbt` run by hand in a fresh clone needs `make catalog` first.
- A list readers see in a deliberate order carries that order as a number,
  `list_order`, because folders sort by name.

The tests used to hold totals, such as 89 indicators and 36 below the national
level, which every dataset changed. They now compare the exact set: each
dataset states how deep each of its indicators reaches, and coverage computed
from the published rows has to equal that. A load that loses its districts
still fails, and names the indicator.

A few shared places remain, because they are choices about the whole site: a
topic's headline figure, the leading figure for an indicator with its own page,
the comparison page and the rankings.
