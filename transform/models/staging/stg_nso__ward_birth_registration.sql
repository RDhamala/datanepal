{{ config(materialized = 'view') }}

/*
  Census 2021 ward tables: children aged 5 and below in households, by birth
  registration and sex (table 06). Member 'all' is the ward's total.

  The area columns are as NSO printed them. int_wards resolves them to a place.
*/

select
    row_id,
    trim(district_name)                  as district_name,
    trim(base_name)                      as base_name,
    unit_type,
    cast(ward_no as integer)             as ward_no,
    member_id,
    cast(children_total as integer)      as children_total,
    cast(children_male as integer)       as children_male,
    cast(children_female as integer)     as children_female,
    erratum
from {{ source('raw_nso_civil_status', 'ward_birth_registration') }}
