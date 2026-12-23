{{ config(materialized = 'view') }}

/*
  Census 2021 ward tables: households and population by sex (table 01).

  The area columns are as NSO printed them. int_wards resolves them to a place.
*/

select
    row_id,
    trim(district_name)                  as district_name,
    trim(base_name)                      as base_name,
    unit_type,
    cast(ward_no as integer)             as ward_no,
    cast(households as integer)          as households,
    cast(population_total as integer)    as population_total,
    cast(population_male as integer)     as population_male,
    cast(population_female as integer)   as population_female
from {{ source('raw_nso_wards', 'ward_population') }}
