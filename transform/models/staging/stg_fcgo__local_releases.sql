{{ config(materialized = 'view') }}

/*
  FCGO's federal ledger, local-government rows: one per (fiscal year, MoF
  code). Rupees with paisa, as the statement prints them. The ledger's
  identities were checked at ingestion; assert_fcgo_releases_reconcile checks
  the totals again after typing.
*/

select
    trim(fiscal_year)                       as fiscal_year,
    trim(budget_code)                       as budget_code,
    cast(original_budget     as double)     as original_budget,
    cast(virement_in         as double)     as virement_in,
    cast(virement_out        as double)     as virement_out,
    cast(net_budget          as double)     as net_budget,
    cast(released            as double)     as released,
    cast(spent               as double)     as spent,
    cast(unspent             as double)     as unspent,
    cast(source_transfer_in  as double)     as source_transfer_in,
    cast(source_transfer_out as double)     as source_transfer_out,
    source_url
from {{ source('raw_fcgo_statements', 'local_releases') }}
