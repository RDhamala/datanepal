{{ config(materialized = 'view') }}

/*
  Census 2021 ward tables: literacy of the population aged 5 and over, by sex
  (table 03).

  The area columns are as NSO printed them. int_wards resolves them to a place.
*/

select
    row_id,
    trim(district_name)                  as district_name,
    trim(base_name)                      as base_name,
    unit_type,
    cast(ward_no as integer)             as ward_no,
    sex,
    cast(population_5plus as integer)     as population_5plus,
    cast(can_read_and_write as integer)   as can_read_and_write,
    cast(can_read_only as integer)        as can_read_only,
    cast(cannot_read_or_write as integer) as cannot_read_or_write,
    cast(literacy_not_stated as integer)  as literacy_not_stated
from {{ source('raw_nso_wards', 'ward_literacy') }}
