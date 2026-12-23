{{ config(materialized = 'view') }}

/*
  NRB's customs-based merchandise trade, million rupees at current prices: one
  row per (fiscal year, flow, trade partner, goods group), 'all' being the
  total of either. flow is exports, imports or balance; a balance is printed by
  partner only. The connector checked goods against totals, partners against
  all partners, and the balance, across three workbooks before loading.
*/

select
    trim(fiscal_year)               as fiscal_year,
    trim(fiscal_year_ad)            as fiscal_year_ad,
    trim(flow)                      as flow,
    trim(trade_partner)             as trade_partner,
    trim(goods_group)               as goods_group,
    cast(value_mn_npr as double)    as value_mn_npr,
    nullif(trim(flag), '')          as flag,
    source_url
from {{ source('raw_nrb_foreign_trade', 'merchandise_trade') }}
