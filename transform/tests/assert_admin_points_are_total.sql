/*
  Every province, district, local unit and protected area has a point.

  The 2026-12-08 COD-AB release moved these out of the admin sheets into a
  separate layer joined in int_places. A left join that misses is silent: the
  place still exists, it just carries a NULL point. Counted against the known
  structure, not against the join's own row count.
*/

with expected as (
    select 'province'            as place_type, 7   as n
    union all select 'district',                77
    union all select 'metropolitan',            6
    union all select 'sub_metropolitan',        11
    union all select 'municipality',            276
    union all select 'rural_municipality',      460
    union all select 'protected_area',          22
),

actual as (
    select place_type, count(*) as n
    from {{ ref('int_places') }}
    where center_lat is not null
      and center_lon is not null
      -- Nepal's bounding box, so a lat/lon swap cannot pass as coverage.
      and center_lat between 26.3 and 30.5
      and center_lon between 80.0 and 88.3
      and valid_to is null
    group by place_type
)

select
    e.place_type,
    e.n              as expected_count,
    coalesce(a.n, 0) as actual_count
from expected e
left join actual a on a.place_type = e.place_type
where coalesce(a.n, 0) != e.n
