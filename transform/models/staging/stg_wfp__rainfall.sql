{{ config(materialized = 'view') }}

/*
  Rainfall per place and dekad. Final figures only: a forecast or preliminary
  one is replaced within weeks, and would be published as a revision each time.
*/

select
    trim(place_pcode)                as place_pcode,
    cast(admin_level as integer)     as admin_level,
    cast(dekad_start as date)        as dekad_start,
    cast(n_pixels as double)         as n_pixels,
    cast(rainfall_mm as double)      as rainfall_mm,
    cast(normal_mm as double)        as normal_mm
from {{ source('raw_wfp_rainfall', 'rainfall') }}
where version = 'final'
