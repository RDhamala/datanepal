{{ config(materialized = 'view') }}

/*
  NSO's population projections by local government, one row per place and year,
  with the names the codes stand for. Every year NSO serves is kept here,
  including the adjusted 2021 start, which the tests check places against.
*/

select
    a.district_name,
    a.local_name,
    p.district_code,
    p.local_code,
    cast(p.year as integer)             as year,
    cast(p.population_total as integer) as persons
from {{ source('raw_nso_local_projections', 'local_projections') }} p
left join {{ ref('nso_local_projection_areas') }} a using (district_code, local_code)
