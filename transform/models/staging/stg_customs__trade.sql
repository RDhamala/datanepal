{{ config(materialized = 'view') }}

/*
  Customs' Foreign Trade Statistics, one row per (fiscal year, month,
  breakdown, code, flow) as printed, in thousands of rupees. month_number
  counts Nepali months from Shrawan (1); every value is the fiscal year to the
  end of that month. breakdown is 'total' (Table 1), 'chapter' (Table 2, code
  is the two-digit HS chapter, label its printed title) or 'partner'
  (Table 3, code is the partner as Customs names it). The connector checked
  that chapters and partners each sum to Table 1 before loading.
*/

select
    trim(fiscal_year)               as fiscal_year,
    cast(month_number as integer)   as month_number,
    trim(breakdown)                 as breakdown,
    trim(code)                      as code,
    trim(label)                     as label,
    trim(flow)                      as flow,
    cast(value as double)           as value_thousand,
    source_url
from {{ source('raw_customs_trade', 'trade_values') }}
