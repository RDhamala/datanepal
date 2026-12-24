{{ config(severity = 'error', error_if = '>0') }}

/*
  NRB prints whole-year trade twice: in the CMEFS tables (annex 8) and in the
  trade workbooks nrb-foreign-trade publishes from. Only the second is
  published; the first is the external check on both parsers, and on the
  CMEFS connector reading the right rows of its annexes. Exports, imports
  and the balance must agree year for year to 0.01%, and every year both
  hold must be compared: a join that matched nothing would otherwise pass.
*/

with cmefs as (
    select fiscal_year, series, value as value_mn
    from {{ ref('stg_nrb__cmefs') }}
    where annex = 'trade_annual'
),
trade as (
    select fiscal_year,
           case flow when 'balance' then 'trade_balance' else flow end as series,
           value_mn_npr as value_mn
    from {{ ref('stg_nrb__foreign_trade') }}
    where trade_partner = 'all' and goods_group = 'all'
),
compared as (
    select fiscal_year, series, c.value_mn as cmefs_value, t.value_mn as trade_value
    from cmefs c inner join trade t using (fiscal_year, series)
)

select fiscal_year || ' ' || series as key,
       'CMEFS ' || cmefs_value || ' vs trade workbook ' || trade_value as problem
from compared
where abs(cmefs_value - trade_value) > 0.0001 * abs(trade_value)

union all
select 'overlap', 'only ' || count(*) || ' values compared, expected at least 21'
from compared having count(*) < 21
