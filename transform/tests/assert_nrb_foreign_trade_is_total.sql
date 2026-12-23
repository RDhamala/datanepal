{{ config(severity = 'error', error_if = '>0') }}

/*
  NRB's merchandise trade reaches the published table whole.

  int_observations reaches dates through np_fiscal_years on an inner join, so
  a year the seed cannot date falls out without an error.

  - every staged row of a dateable year is published;
  - the newest staged year is among them, and is 2082/83 or later;
  - every published year has exports and imports for 4 partners x (10 kinds of
    goods + the total) and 4 balances: 92 rows. 2075/76 has 82, because NRB's
    sheet of exports to China by goods has no row for it.
*/

with staged as (
    select s.*
    from {{ ref('stg_nrb__foreign_trade') }} s
    inner join {{ ref('np_fiscal_years') }} using (fiscal_year)
),
published as (
    select fy.fiscal_year, count(*) as n
    from {{ ref('int_observations') }} o
    inner join {{ ref('np_fiscal_years') }} fy using (period_start, period_end)
    where o.dataset_id = 'nrb-foreign-trade'
    group by 1
)

select 'row count' as key,
       'staged ' || (select count(*) from staged)
       || ' dateable rows, published ' || coalesce((select sum(n) from published), 0) as problem
where (select count(*) from staged) <> coalesce((select sum(n) from published), 0)

union all
select fiscal_year, 'has ' || n || ' rows'
from published
where n <> case when fiscal_year = '2075/76' then 82 else 92 end

union all
select 'years', 'only ' || count(*) || ' fiscal years published, expected at least 8'
from published having count(*) < 8

union all
select 'newest year', 'the newest staged year is not published, or is older than 2082/83'
where (select max(fiscal_year) from {{ ref('stg_nrb__foreign_trade') }})
      is distinct from (select max(fiscal_year) from published)
   or coalesce((select max(fiscal_year) from published), '') < '2082/83'
