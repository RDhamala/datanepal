{{ config(materialized = 'view') }}

/*
  Census 2021 ward table of birthplace. Areas are named as in the longform
  tables, which spell two districts differently from the crosswalk. The other
  ward tables print one unit under its earlier name (nso_ward_name_fixes), and
  int_wards keeps that name as the key, so it is applied here in reverse.
*/

select
    a.row_id,
    coalesce(f.census_name, trim(a.district_name)) as district_name,
    coalesce(w.ward_table_name, trim(a.base_name)) as base_name,
    a.unit_type,
    cast(a.ward_no as integer)                     as ward_no,
    cast(a.population_total as integer)            as population_total,
    cast(a.born_same_local_unit as integer)        as born_same_local_unit,
    cast(a.born_elsewhere_in_nepal as integer)     as born_elsewhere_in_nepal,
    cast(a.born_abroad as integer)                 as born_abroad,
    cast(a.birthplace_not_stated as integer)       as birthplace_not_stated
from {{ source('raw_nso_migration', 'ward_birthplace') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
left join {{ ref('nso_ward_name_fixes') }} w
    on w.district_name = trim(a.district_name)
   and w.census_name = trim(a.base_name)
