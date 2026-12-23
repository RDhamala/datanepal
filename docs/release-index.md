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

## Shared indicator history

The local index also materializes a reviewed subset of the facts. The CSV
in catalog/registry/*/series.csv fixes the source, measure, unit, date type, exact
dimension slice and administrative levels. Add rules only after checking
coverage. No new observations come from the prototype.

- Use indicator_headline for one preferred row per place and indicator.
  Census population takes precedence over an annual estimate. Household
  residents have their own local series. Keep the scope visible.
- Use indicator_coverage to filter the directory by level. For a specific
  place restrict series_history to the place ID and non-null amounts.
- Use series_history for charts and accessible tables. Order by period_start.
  Retain missing points as gaps. Never plot multiple revisions as history.
  The observation ID and revision locate the original record in the ledger.
- Use compare_latest with one series and two to four distinct place IDs.
  The first is the baseline. No rows means no shared eligible period.
  Compare only after checking that the chosen geographic definitions are
  compatible. The index does not reconcile historical boundary changes.

```sql
select period_label, amount, status, absolute_change, change_unit,
       relative_change_pct, source_url, observation_id, revision
from series_history
where series_id = 'inflation_fy'
order by period_start;

select place_id, period_label, amount, difference, change_unit, difference_pct
from compare_latest('literacy_rate', ['pl_949b391a2b1c','pl_32cf156da8da']);
```

A value change is computed only for consecutive complete calendar or seeded
fiscal intervals of the same status. Census dates remain discrete points.
Relative changes need a positive baseline. Fiscal labels come from the
reviewed seed. A missing calendar mapping fails the build. Source and
status travel with each point. A gap in a series is never filled from a
different source. Numeric access is limited to the explicitly allowed
statuses. Changes to the series rules require rebuilding the index.
The release ID identifies the underlying data, so keep the repository
revision alongside it when reproducing a particular presentation.

## Breakdown and transfer queries

Use indicator_coverage to discover all indicator IDs. The national party
measures and constituency votes deliberately have no scalar headline.
Use place_type for seats, whose admin_level is null. For a specific place,
select the available date first, then keep the entire breakdown for that
date. An absent party result is not a zero.

```sql
select member_id, amount, table_total, share_of_total_pct, member_role,
       observation_id, denominator_id, denominator_revision
from indicator_breakdown
where indicator_id = 'households_by_facility' and admin_level = 0
order by amount desc;

select place_id, member_id, value_text, period_label, source_url
from indicator_breakdown where member_role = 'winner';
```

Look up the axis and member ID together in the published dimension members
table. Keep the elected member's attested spelling. Independent votes are
pooled and cannot establish a candidate ranking. The 2026 election has no
inferred historical results.

For census breakdowns use the published all-sex slice. Shares use each
table's own total for the same place, period, source and status. Facilities
overlap, so use individual bars and never sum them. The household size
total includes institutions above local level. Local counts omit people in
institutions. Avoid comparing these scopes as interchangeable populations.

For federal transfers, transfer_allocation selects the Ministry budget and
transfer_release selects FCGO actual releases. Both use the all-grant,
all-expenditure total. The headline prefers a release even if a newer
budget is available. Use series_history to display the two stages separately.

## Census population in 2011 and 2021

The National Statistics Office's [Population Composition of Nepal (2024)](https://censusnepal.cbs.gov.np/results/files/result-folder/Final%20Population%20Composition.pdf)
reports both censuses for the same set of places in Table 3.3 and Annex 2.
Use this view for the two-census comparison. It returns Nepal, seven provinces
and 77 districts. It does not impute municipal figures or change the existing
population headline.

```sql
select census_year, amount, change_count, round(change_pct, 2) as change_pct,
       publisher, source_table, source_url
from census_population_history
where place_id = 'pl_949b391a2b1c'
order by census_year;
```

The change is over the whole interval. Keep the geography note with the chart.
The 2011 column uses the later report's geographic presentation, including
separate counts for the successors of Nawalparasi and Rukum. These are not
estimates obtained from weights or historical boundary polygons.

The two halves of Annex 2 are ranked independently. Pair districts by identity,
never by rank. The CSV preserves the report label alongside the reviewed OCHA
code and expected spine name. A refresh must reproduce all 85 mappings, match
every 2021 anchor and reconcile each parent in both years. For a correction,
review the original tables again and commit the updated source and checks
together. The source digest identifies the normalized transcription and its
metadata. Cite the report, table, source label, census year and source digest.
Only the 2021 rows have a matching observation revision in the original ledger.
The 2011 rows are a separate, versioned input to the local release index.
No public export, website or history ledger is rewritten by this step.

## Local literacy, households and absence abroad

Run `make release-index` and query `warehouse/release.duckdb`. The
`census_social_history` view has one row per place, measure and census.
Use its stable place ID or full OCHA P-code. Repeated local names and
workbook numbers are unsafe on their own.

```sql
select display_name, census_year, indicator_id, amount, absolute_change,
       change_unit, relative_change_pct, publisher, source_url, source_sheet, source_row
from census_social_history
where pcode = 'NP0666402' and indicator_id in
    ('literacy_rate', 'households', 'absent_population_abroad')
order by indicator_id, census_year;
```

The example selects Simkot. Changes cover 2011 to 2021, with 2011 as
the baseline. Relative change requires a positive baseline. Display
absolute changes in literacy as percentage points. Round only at display.

| Measure | 2011 source and interpretation |
|---|---|
| Literacy | Individual Table 2.6, both sexes. Divide those who can read and write by the population aged five and over. The two counts are available as literate_population and population_5plus. |
| Households | Individual Table 2.1. District, province and national counts include institutional households. Local governments cover private households only. |
| Absence abroad | Household Table 1.10, absent population column. People reported abroad by households in Nepal, attributed to the reporting household. This is a census count, not the number of departures during the decade. |

The [NSO archive](https://www.nsonepal.gov.np/content/7695/7695-population-2011/)
hosts the CBS tables in the later local structure. The P-code crosswalk in
`quality/census_social.csv` retains each workbook label, local number within
district and one-based Excel rows. The 2011 names can differ from the
current spine. For example, the report uses Sulikot for Barpak Sulikot.
Display the spine name. The split Rukum and Nawalparasi rows are identified
by province. No allocation weights or estimated local figures are used.
Treat these as retabulated counts, not proof that contemporary boundary
polygons existed at the time of enumeration.

The national row sums the seven province totals. It has no single cell.
For district reconciliation, add the separate institutional rows only
to the household, population and literacy inputs. The absence count
already reconciles across reporting households. The [national report](https://censusnepal.cbs.gov.np/results/files/result-folder/National%20Report_English.pdf#page=18)
independently confirms absentee totals. Metadata in `quality/census_social.json`
uses the project's NSO attribution decision. It records the publisher files
and SHA-256 hashes. Retain the comparison digest alongside the release ID.
Only 2021 has observation revision IDs in the original warehouse.

For a source audit, obtain the two unmodified workbooks linked in that JSON
and run the following from the repository root, with the individual file first.

```sh
.venv/bin/python -m verify_census_workbooks 1695381122_13.xlsx 1695381122_54.xlsx
```

The ordinary build uses only the committed aggregates. Investigate changed
workbook hashes, place identities or totals before updating an edition.
Keep the previous input and citation in version control. No source workbook
is served from the website.
