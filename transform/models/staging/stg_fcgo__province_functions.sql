{{ config(materialized = 'view') }}

/*
  FCGO annex 2.7: province government spending by function (COFOG), one
  row per (fiscal year, COFOG code, province column). Rupees with paisa.
  A code is a division ("07"), a group within it ("07.3"), or "total".
  The column is the province's place in the printed table, in
  constitutional order; fcgo_province_crosswalk turns it into a P-code.
  The table's identities and its totals against another annex were
  checked at ingestion.
*/

select
    trim(fiscal_year)                       as fiscal_year,
    trim(cofog_code)                        as cofog_code,
    case
        when trim(cofog_code) = 'total' then 'total'
        when length(trim(cofog_code)) = 2 then 'division'
        else 'group'
    end                                     as cofog_level,
    cast(province_column as integer)        as province_column,
    cast(amount as decimal(20, 2))          as amount,
    source_url
from {{ source('raw_fcgo_statements', 'province_functions') }}
