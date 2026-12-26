{{ config(severity = 'error', error_if = '>0') }}

/*
  NRB's CMEFS tables reach the published table whole, current, and right.

  int_observations dates every row on joins to np_fiscal_years and
  np_fiscal_months, so a year or month either seed cannot date drops out
  without an error. This counts what should arrive:

  - every staged value of a mapped series whose period can be dated is
    published exactly once -- except the twelfth month's year-to-date total,
    which is the whole year;
  - no fiscal-year-to-date figure covers twelve months;
  - the newest month is no older than Ashwin 2083/84 (mid-October 2026,
    three months in), so a refresh that silently kept a stale workbook fails;
  - the edition's own fiscal year is provisional throughout;
  - three figures from years NRB no longer revises, read from the published
    table and compared with the annex to 0.5%: remittances in 2076/77,
    reserves at the end of Ashadh 2079/80, and food
    inflation in Poush 2079/80 (NRB's "January"). A unit or scaling slip moves these by orders
    of magnitude; a misread row moves them by more than 0.5%.
*/

with staged as (
    select s.*, m.indicator_id, m.period_type
    from {{ ref('stg_nrb__cmefs') }} s
    inner join (
        select distinct annex, series, indicator_id, period_type from (values
            ('bop_annual', 'current_account', 'current_account_balance_npr', 'fiscal_year'),
            ('bop_annual', 'bop', 'balance_of_payments_npr', 'fiscal_year'),
            ('bop_annual', 'remittances', 'workers_remittances_npr', 'fiscal_year'),
            ('bop_monthly', 'current_account', 'current_account_balance_npr', 'fiscal_year_to_date'),
            ('bop_monthly', 'bop', 'balance_of_payments_npr', 'fiscal_year_to_date'),
            ('bop_monthly', 'remittances', 'workers_remittances_npr', 'fiscal_year_to_date'),
            ('trade_monthly', 'exports', 'merchandise_exports_npr', 'fiscal_year_to_date'),
            ('trade_monthly', 'imports', 'merchandise_imports_npr', 'fiscal_year_to_date'),
            ('trade_monthly', 'trade_balance', 'merchandise_trade_balance_npr', 'fiscal_year_to_date'),
            ('prices', 'cpi_yoy_all', 'cpi_inflation_monthly', 'month'),
            ('prices', 'cpi_yoy_food', 'cpi_inflation_monthly', 'month'),
            ('prices', 'cpi_yoy_nonfood', 'cpi_inflation_monthly', 'month'),
            ('reserves_monthly', 'reserves_usd_m', 'foreign_exchange_reserves_usd', 'month'),
            ('reserves_monthly', 'import_months', 'foreign_exchange_reserves_import_months', 'month')
        ) as t(annex, series, indicator_id, period_type)
    ) m using (annex, series)
),
dateable as (
    select indicator_id, period_type, count(*) as n
    from staged s
    where (period_type = 'fiscal_year'
           and fiscal_year in (select fiscal_year from {{ ref('np_fiscal_years') }}))
       or (period_type <> 'fiscal_year'
           and fiscal_year in (select fiscal_year from {{ ref('np_fiscal_months') }})
           and not (period_type = 'fiscal_year_to_date' and month_number = 12))
    group by 1, 2
),
published as (
    select o.*, fm.month_number, fm.fiscal_year
    from {{ ref('int_observations') }} o
    left join {{ ref('np_fiscal_months') }} fm on fm.period_end = o.period_end
    where o.dataset_id = 'nrb-cmefs'
),
counts as (
    select indicator_id, period_type, count(*) as n
    from published group by 1, 2
),
pins as (
    select * from (values
        ('workers_remittances_npr', 'fiscal_year', date '2020-07-15', 875026956777.0),
        ('foreign_exchange_reserves_usd', 'month', date '2023-07-16', 11708849232.0),
        ('cpi_inflation_monthly', 'month', date '2023-01-14', 4.816341815692169)
    ) as t(indicator_id, period_type, period_end, expected)
)

select d.indicator_id || ' ' || d.period_type as key,
       'staged ' || d.n || ' dateable values, published ' || coalesce(c.n, 0) as problem
from dateable d left join counts c using (indicator_id, period_type)
where d.n <> coalesce(c.n, 0)

union all
select indicator_id || ' ' || period_end, 'a fiscal-year-to-date figure covers the whole year'
from published where period_type = 'fiscal_year_to_date' and month_number = 12

union all
select 'newest month', 'newest is ' || max(period_end) || ', expected 2026-10-17 or later'
from published where period_type in ('month', 'fiscal_year_to_date')
having max(period_end) < date '2026-10-17'

union all
select indicator_id || ' ' || period_end, 'the edition''s own year is ' || status
from published
where fiscal_year = (select max(fiscal_year) from {{ ref('stg_nrb__cmefs') }})
  and status <> 'provisional'

union all
select p.indicator_id || ' ' || p.period_end,
       'expected ' || p.expected || ', published ' || coalesce(cast(o.value_numeric as varchar), 'nothing')
from pins p
left join published o
    on o.indicator_id = p.indicator_id and o.period_type = p.period_type
   and o.period_end = p.period_end
   and (o.indicator_id <> 'cpi_inflation_monthly'
        or o.dimensions = [struct_pack(dimension_id := 'cpi_group', member_id := 'food_beverages')])
where o.value_numeric is null or abs(o.value_numeric - p.expected) > 0.005 * abs(p.expected)
