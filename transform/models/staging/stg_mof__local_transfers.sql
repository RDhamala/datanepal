{{ config(materialized = 'view') }}

/*
  MoF's federal grants to each local government, one row per (fiscal year,
  MoF code). Rupees, converted from the books' Rs lakh at ingestion. The
  identities between columns were checked there; assert_mof_transfers_reconcile
  checks them again after typing.
*/

select
    trim(fiscal_year)                              as fiscal_year,
    trim(budget_code)                              as budget_code,
    cast(equalization_minimum     as bigint)       as equalization_minimum,
    cast(equalization_formula     as bigint)       as equalization_formula,
    cast(equalization_performance as bigint)       as equalization_performance,
    cast(equalization_total       as bigint)       as equalization_total,
    cast(conditional_current      as bigint)       as conditional_current,
    cast(conditional_capital      as bigint)       as conditional_capital,
    cast(conditional_total        as bigint)       as conditional_total,
    cast(special_current          as bigint)       as special_current,
    cast(special_capital          as bigint)       as special_capital,
    cast(special_total            as bigint)       as special_total,
    cast(complementary_capital    as bigint)       as complementary_capital,
    cast(total_current            as bigint)       as total_current,
    cast(total_capital            as bigint)       as total_capital,
    cast(total                    as bigint)       as total,
    source_url
from {{ source('raw_mof_transfers', 'local_transfers') }}
