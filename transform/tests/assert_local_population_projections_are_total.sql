{{ config(severity = 'error', error_if = '>0') }}

/*
  Every local government has NSO's projection, and it is its own.

  The service answers by code and never names the place, so the pairing is what
  needs proving.

  1. All 753 publish 2026, 2031 and 2036.
  2. Each starts, in 2021, within 3% of its own census count (Narpa Bhumi, 396
     people, within 11%). Two places' figures exchanged would show here.
  3. Each district's local governments, with the people the census counted in
     its institutions, come within 2% of the district's own projection in the
     report. The institutional population is itself projected, so the sum
     drifts as the years pass: by 2036 Mustang, where one person in five lived
     in an institution in 2021, is 1.9% out, and every other district under 1%.
*/

with published as (
    select o.place_id, p.parent_place_id, extract(year from o.period_start) as year,
           o.value_numeric as persons
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p using (place_id)
    where o.indicator_id = 'projected_household_population'
),

started as (
    select s.district_name, s.local_name, s.persons, c.population_total as counted
    from {{ ref('stg_nso__local_population_projections') }} s
    left join {{ ref('stg_nso__census_population') }} c
        on c.level = 'local'
       and c.district_name = s.district_name
       and c.raw_name = s.local_name
    where s.year = 2021
),

districts as (
    select o.place_id, extract(year from o.period_start) as year, o.value_numeric as persons,
           i.value_numeric as institutional
    from {{ ref('observations') }} o
    inner join {{ ref('observations') }} i
        on i.place_id = o.place_id and i.dataset_id = 'nso-nphc-2021'
       and i.indicator_id = 'population'
       and i.dimension_key = 'residence_type=institutional|sex=all'
    where o.indicator_id = 'projected_population'
      and o.dimension_key = 'age_band=all|projection_scenario=medium|sex=all'
)

select cast(year as varchar) as subject, 'has ' || count(distinct place_id) || ' places' as problem
from published
group by year
having count(*) <> 753 or count(distinct place_id) <> 753

union all
select 'years', 'found ' || count(distinct year) || ', expected 3'
from published
having count(distinct year) <> 3

union all
select coalesce(district_name || ' / ' || local_name, 'unnamed code'),
       'starts at ' || persons || ', counted ' || coalesce(cast(counted as varchar), 'nothing')
from started
where counted is null
   or abs(persons - counted) > counted * case when counted < 500 then 0.11 else 0.03 end

union all
select d.place_id || ' ' || d.year,
       'local governments and institutions make ' || (sum(p.persons) + d.institutional)
       || ', projected ' || d.persons
from districts d
left join published p on p.parent_place_id = d.place_id and p.year = d.year
where d.year in (2026, 2031, 2036)
group by d.place_id, d.year, d.persons, d.institutional
having coalesce(abs(sum(p.persons) + d.institutional - d.persons), d.persons) > d.persons * 0.02
