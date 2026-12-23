/*
  The disaster records add up at every level, and each limit in
  int_disaster_records still has the reason it was given.

  Sums alone would pass if every level lost the same records, so the Jajarkot
  earthquake is checked against the 154 deaths the government announced, and
  the years against a complete run from 2018.
*/
with d as (
    select r.*, p.place_type, p.admin_level
    from {{ ref('int_disaster_records') }} r
    left join {{ ref('int_places') }} p using (place_id)
),

by_level as (
    select indicator_id, period_start, hazard, admin_level, sum(value_numeric) as total
    from d
    where period_type = 'year'
    group by all
),

raw as (select * from {{ ref('stg_bipad__incident_totals') }}),

quality as (
    select year, sum(incidents) filter (is_default_ward) / sum(incidents) as share
    from raw
    group by year
)

select 'a record has no place on the spine' as problem
from d where place_id is null or place_type is null

union all
select admin_level || ' does not sum to Nepal: ' || indicator_id || ' ' || period_start || ' ' || hazard
from by_level l
inner join (select * exclude (admin_level) from by_level where admin_level = 0) n
    using (indicator_id, period_start, hazard)
where l.total <> n.total

union all
select 'hazards do not sum to all: ' || indicator_id || ' ' || place_id || ' ' || period_start
from d
group by indicator_id, place_id, period_start, period_type
having sum(value_numeric) filter (hazard = 'all')
       is distinct from sum(value_numeric) filter (hazard <> 'all')

union all
select 'local governments and protected areas do not sum to Nepal, ' || n.indicator_id
from (
    select indicator_id, sum(value_numeric) as total from d
    where admin_level = 0 and hazard = 'all' and year(period_start) <= 2022 group by all
) n
left join (
    select indicator_id, sum(value_numeric) as total from d
    where admin_level = 3 and hazard = 'all' group by all
) l using (indicator_id)
-- National parks and reserves hold a few records; more is a broken crosswalk.
where l.total is null or l.total > n.total or l.total < 0.98 * n.total

union all
select 'districts with a record in ' || year(period_start) || ': ' || count(*)
from d where admin_level = 2 and hazard = 'all' and indicator_id = 'disaster_incidents'
group by period_start having count(*) <> 77

union all
select 'years are not a complete run from 2018'
from (select distinct year(period_start) as y from d where admin_level = 0)
having min(y) <> 2018 or max(y) - min(y) + 1 <> count(*) or max(y) < 2025

union all
select 'earthquake deaths in 2023 are ' || value_numeric
from d
where admin_level = 0 and indicator_id = 'disaster_deaths' and hazard = 'earthquake'
  and year(period_start) = 2023 and value_numeric not between 154 and 160

union all
select 'before 2017 there are ' || count(distinct ward_id) || ' default wards, not 75'
from raw where is_default_ward having count(distinct ward_id) <> 75

union all
select 'too many ' || year || ' records are filed under a default ward to publish local figures'
from quality where year between 2018 and 2022 and share > 0.07
