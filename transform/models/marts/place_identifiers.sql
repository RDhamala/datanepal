{{ config(materialized = 'table') }}

/*
  Published crosswalk from external identifiers to canonical place_ids.

  This table is why a new source does not require name matching: register its
  codes here once and every dataset keyed on them joins cleanly.

  Ward codes are added here rather than in int_place_identifiers because
  int_wards is downstream of it.
*/

with identifiers as (
    select * from {{ ref('int_place_identifiers') }}
    union all by name
    select
        place_id,
        'datanepal_ward'     as id_system,
        ward_code            as id_value,
        'datanepal-internal' as dataset_id,
        true                 as is_authoritative,
        cast(null as date)   as valid_from,
        cast(null as date)   as valid_to
    from {{ ref('int_wards') }}
)

select
    place_id,
    id_system,
    id_value,
    is_authoritative,
    valid_from,
    valid_to,
    dataset_id
from identifiers
order by id_system, id_value
