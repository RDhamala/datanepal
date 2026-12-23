{{ config(materialized = 'view') }}

/*
  Census 2021 population by religion and sex, from NSO's religion workbook.

  One row per area, sex and category, the row total carried as member 'all'.
  The connector has asserted that categories sum to totals and that every level
  is complete. Institutional rows belong to no local unit and are kept so
  assert_religion_reconciles can prove each district equals its local units
  plus its institutions.
*/

select
    row_id,
    level,
    trim(province_name)         as province_name,
    trim(district_name)         as district_name,
    trim(base_name)             as base_name,
    unit_type,
    sex,
    member_id,
    cast(persons as integer)    as persons
from {{ source('raw_nso_census', 'census_religion') }}
