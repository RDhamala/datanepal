{{ config(materialized = 'table') }}

/*
  Registered health facilities for Nepal, provinces, districts and local
  governments, by type of facility and by who runs it.

  The registry reports local governments only, so the levels above are sums
  here. That is safe because every one of the 753 is present
  (assert_health_facilities_reconcile).

  Every place gets every combination, zeros included: a local government with
  no hospital on the list is a finding, and a missing row would read as "not
  known". A level the seed does not classify drops out of the join and fails
  the same test, rather than being counted as something it is not.
*/

with local_counts as (
    select
        c.recorded_on,
        p.place_id,
        l.facility_type,
        c.operator,
        sum(c.facilities) as facilities
    from {{ ref('stg_mohp__facility_counts') }} c
    inner join {{ ref('nhfr_local_unit_crosswalk') }} x using (nhfr_code)
    inner join {{ ref('nhfr_facility_levels') }} l using (facility_level)
    inner join {{ ref('int_places') }} p
        on p.source_pcode = x.ocha_pcode and not p.is_historical
    group by all
),

-- Each local government, and every place above it.
lineage as (
    select l.place_id as local_id, a.place_id
    from {{ ref('int_places') }} l
    inner join {{ ref('int_places') }} a
        on not a.is_historical
       and a.admin_level between 0 and 3
       and starts_with(l.source_pcode, a.source_pcode)
    where l.admin_level = 3 and not l.is_historical
),

totals as (
    select
        c.recorded_on,
        g.place_id,
        coalesce(c.facility_type, 'all') as facility_type,
        coalesce(c.operator, 'all')      as operator,
        sum(c.facilities)                as facilities
    from local_counts c
    inner join lineage g on g.local_id = c.place_id
    group by c.recorded_on, g.place_id, cube (c.facility_type, c.operator)
),

frame as (
    select r.recorded_on, p.place_id, t.facility_type, o.operator
    from (select distinct recorded_on from local_counts) r
    cross join (select distinct place_id from lineage) p
    cross join (
        select distinct facility_type from {{ ref('nhfr_facility_levels') }}
        union all select 'all'
    ) t
    cross join (values ('all'), ('government'), ('non_government')) o(operator)
)

select f.*, coalesce(t.facilities, 0) as facilities
from frame f
left join totals t using (recorded_on, place_id, facility_type, operator)
