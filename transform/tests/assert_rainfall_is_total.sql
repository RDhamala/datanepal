/*
  Nepal, 7 provinces and 77 districts each carry every year since 1981, every
  monsoon since 1981, and twelve monthly averages.

  Three checks against something outside the file itself:

  - The P-codes mean the places we think they do. A district's count of CHIRPS
    cells, about 27.2 square kilometres each at this latitude, must match its
    area in the boundary spine within 15%. Two swapped codes would pass every
    count and fail this.
  - WFP's published average is the mean of its own 1989-2018 figures. If it
    moves to another base period, our "1989 to 2018" label becomes false.
  - Nepal's average year lies between 1,200 and 1,800 mm, and the monsoon brings
    65 to 90% of it. Totals in the wrong unit, or short of dekads, do not.
*/
with published as (
    select o.*, p.place_type
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p using (place_id)
    where o.dataset_id = 'wfp-rainfall-npl'
),

latest as (
    select
        max(year(period_start)) filter (where indicator_id = 'rainfall_annual')  as annual,
        max(year(period_start)) filter (where indicator_id = 'rainfall_monsoon') as monsoon
    from published
),

expected as (
    select t.place_type, t.places, i.indicator_id,
        t.places * case i.indicator_id
            when 'rainfall_annual'  then l.annual - 1980
            when 'rainfall_monsoon' then l.monsoon - 1980
            else 12 end as n
    from (values ('country', 1), ('province', 7), ('district', 77)) t(place_type, places)
    cross join (values ('rainfall_annual'), ('rainfall_monsoon'), ('rainfall_normal')) i(indicator_id)
    cross join latest l
),

counts as (
    select place_type, indicator_id, count(*) as n, count(distinct place_id) as places
    from published
    group by all
),

cells as (
    select place_pcode, any_value(n_pixels) as n_pixels
    from {{ ref('stg_wfp__rainfall') }}
    where admin_level = 2
    group by place_pcode
),

base_period as (
    select
        place_pcode, month(dekad_start) as mon, day(dekad_start) as dy,
        avg(rainfall_mm) filter (where year(dekad_start) between 1989 and 2018) as computed,
        max(normal_mm) as stated_high,
        min(normal_mm) as stated_low
    from {{ ref('stg_wfp__rainfall') }}
    group by all
),

national as (
    select
        sum(value_numeric) as year_mm,
        sum(value_numeric) filter (where dimension_key in (
            'calendar_month=06', 'calendar_month=07', 'calendar_month=08', 'calendar_month=09'
        )) as monsoon_mm
    from published
    where place_type = 'country' and indicator_id = 'rainfall_normal'
)

select 'coverage: ' || coalesce(e.indicator_id, c.indicator_id) || ' '
       || coalesce(e.place_type, c.place_type) as problem
from expected e
full join counts c using (indicator_id, place_type)
where e.n is distinct from c.n or e.places is distinct from c.places

union all
select 'cells do not match the area of ' || c.place_pcode
from cells c
left join {{ ref('places') }} p on p.ocha_pcode = c.place_pcode
where p.area_sqkm is null or abs(c.n_pixels * 27.2 / p.area_sqkm - 1) > 0.15

union all
select 'average is not the 1989-2018 mean: ' || place_pcode
from base_period
where abs(computed - stated_high) > 0.01 or abs(computed - stated_low) > 0.01

union all
select 'national average year or monsoon share is implausible'
from national
where not (year_mm between 1200 and 1800)
   or not (monsoon_mm / year_mm between 0.65 and 0.90)
