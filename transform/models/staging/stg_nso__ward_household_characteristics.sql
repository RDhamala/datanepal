{{ config(materialized = 'view') }}

/*
  Census 2021 ward tables: private households by housing and services (household
  tables 01, 03, 04 and 06-09), one row per category plus the row total 'all'.

  The area columns are as NSO printed them. int_wards resolves them to a place.
*/

select
    row_id,
    trim(district_name)                  as district_name,
    trim(base_name)                      as base_name,
    unit_type,
    cast(ward_no as integer)             as ward_no,
    dimension_id,
    member_id,
    cast(households as integer)           as households
from {{ source('raw_nso_wards', 'ward_household_characteristics') }}
