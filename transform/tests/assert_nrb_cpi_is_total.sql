{{ config(severity = 'error', error_if = '>0') }}

/*
  Every fiscal year of NRB's National CPI that np_fiscal_years can date must
  publish, in all three groups. The intermediate model reaches dates through
  that seed on an inner join, so years before its first cited row stay in
  staging by design -- and a year that falls out for any other reason would
  vanish the same way, silently.

  - each staged year the seed holds publishes exactly 3 observations;
  - the newest staged year (the workbook must reach 2082/83, 2025/26) is
    among them, so a stale workbook or a seed that has fallen behind fails;
  - the overall group is never missing a year another group has.
*/

with staged as (
    select s.fiscal_year, s.cpi_group
    from {{ ref('stg_nrb__cpi_national') }} s
    inner join {{ ref('np_fiscal_years') }} using (fiscal_year)
),
published as (
    select o.period_start, d.member_id as cpi_group
    from {{ ref('int_observations') }} o, unnest(o.dimensions) as t(d)
    where o.dataset_id = 'nrb-cpi'
)

select 'row count' as key,
       'staged ' || (select count(*) from staged)
       || ' dateable rows, published ' || (select count(*) from published) as problem
where (select count(*) from staged) <> (select count(*) from published)

union all
select cast(period_start as varchar), 'has ' || count(*) || ' groups, expected 3'
from published group by period_start having count(*) <> 3

union all
select 'newest year', 'staging does not reach 2082/83'
where not exists (
    select 1 from {{ ref('stg_nrb__cpi_national') }} where fiscal_year = '2082/83'
)

union all
select 'newest year', '2082/83 is staged but not published'
where not exists (select 1 from staged where fiscal_year = '2082/83')
