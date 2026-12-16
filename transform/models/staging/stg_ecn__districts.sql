{{ config(materialized = 'view') }}

/*
  ECN's district lookup. Kept only to test ecn_district_crosswalk against its
  source: ECN numbers districts in its own order, not the P-code order.
*/

select
    cast(ecn_district_id as integer) as ecn_district_id,
    trim(name_ne)                    as name_ne,
    cast(province_id as integer)     as province_id
from {{ source('raw_ecn_hor', 'ecn_districts') }}
