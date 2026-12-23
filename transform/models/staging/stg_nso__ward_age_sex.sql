{{ config(materialized = 'view') }}

/*
  Census 2021 ward tables: population by five-year age group and sex (table 02).
  Band 'all' is the table's own all-ages row: staging keeps it so the build can
  reconcile against table 01, and int_ward_observations drops it.

  The area columns are as NSO printed them. int_wards resolves them to a place.
*/

select
    row_id,
    trim(district_name)                  as district_name,
    trim(base_name)                      as base_name,
    unit_type,
    cast(ward_no as integer)             as ward_no,
    age_band,
    cast(population_total as integer)    as population_total,
    cast(population_male as integer)     as population_male,
    cast(population_female as integer)   as population_female
from {{ source('raw_nso_wards', 'ward_age_sex') }}
