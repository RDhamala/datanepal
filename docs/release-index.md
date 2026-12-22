# Inspect the provenance of a release

Run `make release-index` after setup to check the committed export without
fetching sources or rewriting history. The output is a local DuckDB database
at `warehouse/release.duckdb`. It contains no external file references.
Keep it out of git and the web build.

`make build` tests revision chains and changes of unit or period type against
the previous ledger before the normal fold. It also rebuilds each dimension
key from its published members. A changed unit under the same ID needs
review of the source and the mapping before the fold can proceed.

`make publish` runs the index check after export. The scheduled refresh runs
it before staging a data PR. Pytest independently checks the committed
export, which is what the site reads. A failed index rebuild retains the
last good index. It does not revert an export already written locally.
Do not commit a failed export. Restore or rebuild the affected artifacts.

## Look up a point

Open the index with DuckDB. For example, find the publisher that supplied
a Kathmandu literacy observation and the revision to use for its value.

```sql
select e.publisher_org_id, e.source_url, e.licence_id, e.vintage,
       l.period_start, l.status, l.observation_id, l.revision, e.release_id
from point_lineage l join dataset_edition e using (dataset_id)
where l.place_id = 'pl_949b391a2b1c'
  and l.indicator_id = 'literacy_rate' and l.dimension_key = 'sex=all'
order by l.period_start desc;
```

Each index describes one export. The release ID hashes the manifest bytes
followed by the binary SHA-256 digests of datasets, places, observations
and observation history in that order. It identifies these inputs, not the
original publisher files. Dataset editions preserve the catalog metadata
available at export time. Do not infer a publisher revision date from the
retrieval date. Retrieve values by observation ID and revision from the
matching history Parquet. Approved withdrawals remain in history but are
excluded from the index. An exception in the existing withdrawal seed must
give a reason and match the dataset, indicator and optional period start.

`series_coverage` counts distinct places and rows at each dataset, indicator,
place type, level, period, unit, status and exact dimension slice. Keep
suppressed rows separate. A populated slice alone does not establish a
comparable time series. No dates, boundaries or observation values are
imputed by this check.
