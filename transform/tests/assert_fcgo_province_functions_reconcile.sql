{{ config(severity = 'error', error_if = '>0') }}

/*
  Every division and total row of annex 2.7 must publish. The observation
  model reaches provinces and years on inner joins, so a column or a year
  that fails to resolve would vanish without an error: the partial load
  this platform fears most.

  - published province observations equal staged division and total rows;
  - exactly 7 provinces and Nepal (externally known counts), and the
    three fiscal years the connector reads;
  - every (place, year) has its total, and its divisions sum to it;
  - Nepal's figure is the sum of the seven provinces.
*/

with staged as (
    select * from {{ ref('stg_fcgo__province_functions') }}
    where cofog_level in ('division', 'total')
),
published as (
    select o.place_id, p.place_type, o.period_start, o.dimensions[1].member_id as member_id,
           o.value_numeric
    from {{ ref('int_observations') }} o
    inner join {{ ref('int_places') }} p using (place_id)
    where o.dataset_id = 'fcgo-province-expenditure'
)

select 'row count' as key,
       'staged ' || (select count(*) from staged) || ' rows, published '
       || (select count(*) from published where place_type = 'province') as problem
where (select count(*) from staged)
   <> (select count(*) from published where place_type = 'province')

union all
select 'places', 'expected 7 provinces and Nepal, found '
       || count(distinct case when place_type = 'province' then place_id end) || ' and '
       || count(distinct case when place_type = 'country' then place_id end)
from published
having count(distinct case when place_type = 'province' then place_id end) <> 7
    or count(distinct case when place_type = 'country' then place_id end) <> 1

union all
select 'years', 'expected 3 fiscal years, found ' || count(distinct period_start)
from published
having count(distinct period_start) <> 3

union all
select place_id || ' ' || period_start,
       'divisions sum to ' || sum(value_numeric) filter (where member_id <> 'all')
       || ', total ' || coalesce(max(value_numeric) filter (where member_id = 'all'), -1)
from published
group by place_id, period_start
having count(*) filter (where member_id = 'all') <> 1
    or abs(sum(value_numeric) filter (where member_id <> 'all')
           - max(value_numeric) filter (where member_id = 'all')) >= 1

union all
select n.period_start || ' ' || n.member_id,
       'provinces sum to ' || sum(p.value_numeric) || ', Nepal ' || max(n.value_numeric)
from published n
inner join published p
    on p.period_start = n.period_start and p.member_id = n.member_id
   and p.place_type = 'province'
where n.place_type = 'country'
group by n.period_start, n.member_id
having abs(sum(p.value_numeric) - max(n.value_numeric)) >= 1
