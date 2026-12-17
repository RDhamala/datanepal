{{ config(severity = 'error', error_if = '>0') }}

/*
  FCGO's federal releases to local governments, checked against things the
  observations do not produce themselves.

  - every ledger row reaches an observation: 753 local governments, 77
    districts, 7 provinces and the nation, one figure each per year, so an
    inner join that drops a code under-reports nothing silently;
  - the national figure equals the ledger's sum, so the roll-up neither drops
    nor double-counts;
  - and it equals the total printed in a different annex of the same
    statement (3.5, Rs 272,607,525,832.37 for 2081/82; for 2079/80,
    Rs 297,696,067,403.04, printed on six pages of that statement). 2080/81
    has no row: its ledger is a scanned image;
  - no local government was released more than its net budget, which would
    mean a misread column rather than a fact;
  - every release has a matching allocation for the same place and year, so
    the two can always be set side by side, and each is labelled by status.

  The per-unit gap between FCGO's original budget and MoF's allocation is NOT
  asserted. It is a difference between two official sources (Phungling: MoF
  allocates Rs 1,003.8M, FCGO's ledger starts from Rs 480.3M), and is stated
  in the catalog caveats rather than hidden by a tolerance.
*/

with s as (select * from {{ ref('stg_fcgo__local_releases') }}),
obs as (
    select o.*, p.place_type, fy.fiscal_year,
        case when p.place_type in ('metropolitan', 'sub_metropolitan', 'municipality', 'rural_municipality')
             then 'local' else p.place_type end as level
    from {{ ref('int_observations') }} o
    inner join {{ ref('int_places') }} p using (place_id)
    inner join {{ ref('np_fiscal_years') }} fy
        on fy.period_start = o.period_start and fy.period_end = o.period_end
    -- The dataset also carries local_government_expenditure (schedule 4.1),
    -- which assert_fcgo_local_accounts_reconcile checks.
    where o.dataset_id = 'fcgo-consolidated-financial-statements'
      and o.indicator_id = 'federal_transfers_to_local_governments'
),
allocations as (
    select place_id, period_start, period_end
    from {{ ref('int_observations') }}
    where dataset_id = 'mof-intergovernmental-transfers'
      and dimension_key = 'expenditure_class=all|grant_type=all'
),
expected_counts(level, places) as (
    values ('local', 753), ('district', 77), ('province', 7), ('country', 1)
),
counts as (select fiscal_year, level, count(*) as n from obs group by 1, 2),
stated(fiscal_year, released) as (
    values ('2079/80', 297696067403.04), ('2081/82', 272607525832.37)
)

select s.fiscal_year || ' ' || count(*) as key, 'ledger rows per year, expected 753' as problem
from s group by s.fiscal_year having count(*) <> 753

union all
select c.fiscal_year || ' ' || e.level || ' ' || coalesce(c.n, 0), 'observations at this level, expected ' || e.places
from (select distinct fiscal_year from s) y
cross join expected_counts e
left join counts c on c.fiscal_year = y.fiscal_year and c.level = e.level
where coalesce(c.n, 0) <> e.places

union all
select o.fiscal_year || ' ' || o.value_numeric, 'national release differs from the ledger sum ' || x.total
from obs o
inner join (select fiscal_year, sum(released) as total from s group by 1) x using (fiscal_year)
where o.level = 'country' and abs(o.value_numeric - x.total) > 1

union all
select o.fiscal_year || ' ' || o.value_numeric, 'national release differs from annex 3.5 ' || t.released
from obs o inner join stated t using (fiscal_year)
where o.level = 'country' and abs(o.value_numeric - t.released) > 1

union all
select s.fiscal_year || ' ' || s.budget_code, 'released more than its net budget'
from s where s.released > s.net_budget + 1 or s.released < 0

union all
select o.fiscal_year || ' ' || o.place_id, 'release without an allocation for the same place and year'
from obs o
left join allocations a using (place_id, period_start, period_end)
where a.place_id is null

union all
select o.fiscal_year || ' ' || o.place_id, 'release not labelled actual, or not the grant_type=all total'
from obs o
where o.status <> 'actual' or o.dimension_key <> 'expenditure_class=all|grant_type=all'
