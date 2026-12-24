{{ config(severity = 'error', error_if = '>0') }}

/*
  Every tourism table reaches observations whole, and the published figures
  are the ones MoCTCA publishes.

  Known figures, from outside this year's sheets where possible:
  - 1,197,191 arrivals in 2019 and 1,147,548 in 2024, as the 2024 edition's
    fact sheet prints them; 9,526 in 1964, the first year;
  - 1,162,365 arrivals in 2025, 1,015,735 of them by air;
  - 514,160 foreign visits to protected areas in 2025, 313,549 of them to
    Annapurna Conservation Area;
  - 2,590 teams and 9,820 climbers given permits in 2025, the fact sheet's
    totals, of which 334 teams and 2,766 climbers by the Department of
    Tourism;
  - Rs 88,660.8 million earned from tourism in 2081/82.

  Counts guard against a partial load, which no total above would see if it
  lost a whole year: 62 years of arrivals (1964-2025), 372 months
  (1995-2025), 9 years by nationality and purpose, 20 protected areas, and
  every fiscal year in np_fiscal_years up to 2081/82.
*/

with o as (
    select * from {{ ref('observations') }}
    where dataset_id = 'moctca-tourism-statistics'
),

known(indicator_id, period_type, year_or_fy, dimension_key, expected) as (
    values
        ('tourist_arrivals', 'year', '1964', 'entry_mode=all', 9526),
        ('tourist_arrivals', 'year', '2019', 'entry_mode=all', 1197191),
        ('tourist_arrivals', 'year', '2024', 'entry_mode=all', 1147548),
        ('tourist_arrivals', 'year', '2025', 'entry_mode=all', 1162365),
        ('tourist_arrivals', 'year', '2025', 'entry_mode=air', 1015735),
        ('tourist_arrivals', 'year', '2025', 'nationality=all', 1162365),
        ('tourist_arrivals', 'year', '2025', 'visit_purpose=all', 1162365),
        ('tourist_arrivals', 'year', '2024', 'visit_purpose=trekking_mountaineering', 166394),
        ('tourist_arrivals', 'year', '2024', 'visit_purpose=pilgrimage', 175575),
        ('protected_area_foreign_visitors', 'year', '2025', 'protected_area=all', 514160),
        ('protected_area_foreign_visitors', 'year', '2025', 'protected_area=annapurna', 313549),
        ('mountaineering_teams', 'year', '2025', 'permit_authority=all|sex=all', 2590),
        ('mountaineering_climbers', 'year', '2025', 'permit_authority=all|sex=all', 9820),
        ('mountaineering_teams', 'year', '2025', 'permit_authority=dot|sex=all', 334),
        ('mountaineering_climbers', 'year', '2025', 'permit_authority=dot|sex=all', 2766),
        ('tourism_earnings_npr', 'fiscal_year', '2024', 'none', 88660800000)
),

found as (
    select k.*, o.value_numeric
    from known k
    left join o
        on o.indicator_id = k.indicator_id
       and o.period_type = k.period_type
       and cast(year(o.period_start) as varchar) = k.year_or_fy
       and o.dimension_key = k.dimension_key
)

select indicator_id || ' ' || year_or_fy || ' ' || dimension_key as key,
       coalesce(cast(value_numeric as varchar), 'missing') || ', expected ' || expected as problem
from found
where value_numeric is null or abs(value_numeric - expected) > 0.5

union all
select 'arrival years', count(*) || ', expected 62'
from o where indicator_id = 'tourist_arrivals' and period_type = 'year' and dimension_key = 'entry_mode=all'
having count(*) <> 62

union all
select 'arrival months', count(*) || ', expected 372'
from o where indicator_id = 'tourist_arrivals' and period_type = 'month'
having count(*) <> 372

union all
select 'months sum to years', cast(year(m.period_start) as varchar)
from o m
inner join o y
    on y.indicator_id = 'tourist_arrivals' and y.period_type = 'year'
   and y.dimension_key = 'entry_mode=all' and year(y.period_start) = year(m.period_start)
where m.indicator_id = 'tourist_arrivals' and m.period_type = 'month'
group by year(m.period_start), y.value_numeric
having sum(m.value_numeric) <> y.value_numeric

union all
-- 1974 to 2024. The source stars 2025's stay without saying why, so the
-- connector holds it; a 2025 row here means the star was stripped.
select 'average stay years', count(*) || ' to ' || max(year(period_start)) || ', expected 51 to 2024'
from o where indicator_id = 'tourist_average_stay'
having count(*) <> 51 or max(year(period_start)) <> 2024

union all
select 'nationality years', count(distinct period_start) || ', expected 9'
from o where dimension_key like 'nationality=%'
having count(distinct period_start) <> 9

union all
select 'purpose years', count(distinct period_start) || ', expected 9'
from o where dimension_key like 'visit_purpose=%'
having count(distinct period_start) <> 9

union all
select 'protected areas', count(distinct dimension_key) - 1 || ', expected 20'
from o where indicator_id = 'protected_area_foreign_visitors'
having count(distinct dimension_key) - 1 <> 20

union all
select 'earnings years', count(*) || ' of ' || (
    select count(*) from {{ ref('np_fiscal_years') }} where fiscal_year <= '2081/82'
)
from o where indicator_id = 'tourism_earnings_npr'
having count(*) <> (select count(*) from {{ ref('np_fiscal_years') }} where fiscal_year <= '2081/82')
