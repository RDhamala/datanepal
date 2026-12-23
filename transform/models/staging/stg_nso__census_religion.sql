{{ config(materialized = 'view') }}

/*
  Census 2021 population by religion, from NSO's religion workbook.

  One row per area and category, the row total carried as member 'all'. The
  connector has checked every figure in the workbook, by sex and at every
  level, before combining groups of under ten people. `persons` is NULL for a
  group that was combined; member 'small_groups' carries their sum, and exists
  only where something was combined.

  Institutional rows carry a total alone. They belong to no local unit and are
  kept so assert_religion_reconciles can prove each district equals its local
  units plus its institutions.
*/

select
    row_id,
    level,
    trim(province_name)         as province_name,
    trim(district_name)         as district_name,
    trim(base_name)             as base_name,
    unit_type,
    member_id,
    cast(persons as integer)    as persons,
    is_combined
from {{ source('raw_nso_census', 'census_religion') }}
