{{ config(materialized = 'view') }}

/*
  NRB's Current Macroeconomic and Financial Situation tables, one row per
  (annex, series, fiscal year, month) as printed: millions of rupees or
  dollars, billions of rupees for rupee reserves, percent for shares and
  changes. month_number counts Nepali months from Shrawan (1) to Ashadh (12)
  and is null in the annual annexes; mid_month is the Gregorian month NRB
  labels it with. Monthly flows are fiscal-year-to-date totals. The connector
  checked contiguity, the edition's newest month, every July against its
  annual annex, the trade identity and every CPI change before loading.
*/

select
    trim(annex)                     as annex,
    trim(series)                    as series,
    trim(fiscal_year)               as fiscal_year,
    trim(fiscal_year_ad)            as fiscal_year_ad,
    cast(month_number as integer)   as month_number,
    trim(mid_month)                 as mid_month,
    cast(value as double)           as value,
    cast(provisional as boolean)    as provisional,
    trim(edition)                   as edition,
    source_url
from {{ source('raw_nrb_cmefs', 'cmefs_values') }}
