{{ config(materialized = 'view') }}

/*
  OCHA's representative point per admin unit, keyed by P-code.

  Until the 2026-12-08 COD-AB release these were center_lat/center_lon columns
  on the admin sheets; they now arrive as a separate point layer. They are the
  publisher's points rather than centroids computed here -- see
  ingestion/sources/hdx_boundaries.py for how far they sit from the old ones.
*/

select
    trim(pcode)                   as pcode,
    cast(admin_level as integer)  as admin_level,
    cast(lat as double)           as center_lat,
    cast(lon as double)           as center_lon
from {{ source('raw_hdx_boundaries', 'admin_points') }}
where pcode is not null
