{{ config(materialized = 'table') }}

/*
  Rainfall totals in millimetres, for Nepal, 7 provinces and 77 districts:

    rainfall_annual    January to December, complete years only
    rainfall_monsoon   June to September, complete seasons only
    rainfall_normal    each calendar month's 1989-2018 average

  A total is published only when all of its dekads are final: 36 for a year,
  12 for a monsoon. A year with one missing would still have a total, and it
  would read as a dry year.

  WFP publishes no national figure. Nepal's is the average over the grid cells
  of the seven provinces, which is how WFP makes a province's figure: weighting
  its districts by their cells gives the province to within 0.0001 mm.

  Rounded to 0.1 mm through DECIMAL, so a parallel sum of doubles cannot turn
  into a revision of a published figure.
*/

with province_and_district as (
    select
        pi.place_id,
        s.dekad_start,
        s.rainfall_mm,
        s.normal_mm
    from {{ ref('stg_wfp__rainfall') }} s
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = s.place_pcode
),

national as (
    select
        (select place_id from {{ ref('int_places') }} where place_type = 'country') as place_id,
        dekad_start,
        sum(rainfall_mm * n_pixels) / sum(n_pixels) as rainfall_mm,
        sum(normal_mm * n_pixels) / sum(n_pixels)   as normal_mm
    from {{ ref('stg_wfp__rainfall') }}
    where admin_level = 1
    group by dekad_start
),

dekads as (
    select
        place_id,
        dekad_start,
        year(dekad_start)                     as yr,
        month(dekad_start)                    as mon,
        cast(rainfall_mm as decimal(12, 6))   as rainfall_mm,
        cast(normal_mm as decimal(12, 6))     as normal_mm
    from (
        select * from province_and_district
        union all by name
        select * from national
    )
)

select
    'rainfall_annual'                         as indicator_id,
    place_id,
    make_date(yr, 1, 1)                       as period_start,
    make_date(yr, 12, 31)                     as period_end,
    'year'                                    as period_type,
    cast(round(sum(rainfall_mm), 1) as double) as value_numeric,
    cast(null as varchar)                     as calendar_month
from dekads
group by place_id, yr
having count(*) = 36

union all
select
    'rainfall_monsoon',
    place_id,
    make_date(yr, 6, 1),
    make_date(yr, 9, 30),
    'season',
    cast(round(sum(rainfall_mm), 1) as double),
    null
from dekads
where mon between 6 and 9
group by place_id, yr
having count(*) = 12

union all
-- The average repeats on every year's rows, so one complete year carries it.
select
    'rainfall_normal',
    place_id,
    date '1989-01-01',
    date '2018-12-31',
    'multi_year',
    cast(round(sum(normal_mm), 1) as double),
    lpad(cast(mon as varchar), 2, '0')
from dekads
where yr = 2018
group by place_id, mon
