{{ config(materialized = 'view') }}

/*
  NRB's National Consumer Price Index: annual average index and its
  percentage change, one row per (fiscal year, CPI group). fiscal_year is
  the Bikram Sambat label np_fiscal_years is keyed by; fiscal_year_ad is the
  Gregorian form the workbook prints. The connector checked contiguity, the
  base year and every printed change against the index before loading.
*/

select
    trim(fiscal_year)               as fiscal_year,
    trim(fiscal_year_ad)            as fiscal_year_ad,
    trim(cpi_group)                 as cpi_group,
    cast(index_value as double)     as index_value,
    cast(pct_change  as double)     as pct_change,
    trim(base_year)                 as base_year,
    source_url
from {{ source('raw_nrb_cpi', 'cpi_national') }}
