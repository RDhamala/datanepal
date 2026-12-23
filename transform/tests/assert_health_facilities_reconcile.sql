/*
  Published health facility counts equal the registry's, at every level.

  The registry's total is read before the crosswalk and the level seed, so a
  place or a level that either one misses shows up here as lost facilities.
  Coverage is asserted against the known 838 places, and every local
  government must have a public primary care facility: a zero there means a
  partial list, which is what the disaster portal's copy of this registry is.
*/

with o as (
    select o.*, p.place_type,
        split_part(split_part(dimension_key, '|', 1), '=', 2) as facility_type,
        split_part(split_part(dimension_key, '|', 2), '=', 2) as operator
    from {{ ref('int_observations') }} o
    inner join {{ ref('int_places') }} p using (place_id)
    where o.indicator_id = 'health_facilities'
),
registry as (
    select recorded_on, sum(facilities) as n
    from {{ ref('stg_mohp__facility_counts') }} group by 1
),
levels as (
    select period_start, case when place_type in ('country', 'province', 'district')
        then place_type else 'local' end as level,
        count(distinct place_id) as places, sum(value_numeric) as n
    from o where facility_type = 'all' and operator = 'all'
    group by all
)

select 'total ' || l.level as key, r.n || ' in the registry, ' || l.n || ' published' as problem
from registry r left join levels l on l.period_start = r.recorded_on
where l.n is distinct from r.n

union all
select 'coverage ' || level, places || ' places' from levels
where places <> case level when 'country' then 1 when 'province' then 7
    when 'district' then 77 else 753 end

union all
select 'types ' || place_id, 'types do not sum to all' from o
group by place_id, period_start, operator
having sum(value_numeric) filter (facility_type <> 'all')
    <> sum(value_numeric) filter (facility_type = 'all')

union all
select 'operators ' || place_id, 'operators do not sum to all' from o
group by place_id, period_start, facility_type
having sum(value_numeric) filter (operator <> 'all')
    <> sum(value_numeric) filter (operator = 'all')

union all
select 'primary care ' || place_id, 'no public primary care facility' from o
where facility_type = 'primary_care' and operator = 'government' and value_numeric < 1
