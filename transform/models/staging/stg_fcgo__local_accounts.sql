{{ config(materialized = 'view') }}

/*
  FCGO schedule 4.1: each local government's own consolidated-fund account,
  one row per (fiscal year, serial). Rupees with paisa. No code: rows reach
  MoF codes through fcgo_local_account_crosswalk, never through name_text,
  which is the PDF's garbled text layer and is kept only so a reviewer can
  read it. The schedule's identities were checked at ingestion.
*/

select
    trim(fiscal_year)                           as fiscal_year,
    cast(serial as integer)                     as serial,
    trim(name_text)                             as name_text,
    trim(district_text)                         as district_text,
    cast(opening_balance        as double)      as opening_balance,
    cast(own_and_shared_revenue as double)      as own_and_shared_revenue,
    cast(subtotal               as double)      as subtotal,
    cast(federal_grants         as double)      as federal_grants,
    cast(province_grants        as double)      as province_grants,
    cast(total_receipts         as double)      as total_receipts,
    cast(total_expenditure      as double)      as total_expenditure,
    cast(closing_balance        as double)      as closing_balance,
    source_url
from {{ source('raw_fcgo_statements', 'local_accounts') }}
