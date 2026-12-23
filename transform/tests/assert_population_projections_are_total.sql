{{ config(severity = 'error', error_if = '>0') }}

/*
  NSO's projections arrive whole, add up, and start from the census.

  1. Every staged figure publishes. The model reaches places on names, on an
     inner join, so a respelled district would vanish without an error.
  2. Nepal has every year from 2022 to 2051 in three scenarios; 7 provinces and
     77 districts have every fifth year from 2026, in the medium one.
  3. Age bands sum to all ages, and districts to provinces to Nepal. The report
     rounds each figure on its own, so sums may differ by a person or two a
     part.
  4. Nepal's figures are the ones NSO's report states: 30,034,040 in 2026 and
     33,536,989 in 2051, or 34,485,224 and 30,436,189 in the high and low.
  5. No place's 2026 figure implies more than 4% growth or decline a year since
     the 2021 census: one district's figures under another's name would.
*/

with published as (
    select
        o.place_id, p.place_type, p.parent_place_id,
        extract(year from o.period_start) as year,
        o.dimension_key, o.value_numeric as persons
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p using (place_id)
    where o.indicator_id = 'projected_population'
),

totals as (
    select * from published
    where dimension_key = 'age_band=all|projection_scenario=medium|sex=all'
),

gaps as (
    select 'rows' as subject, 'staged ' || s.n || ', published ' || p.n as problem
    from (
        select count(*) as n from {{ ref('stg_nso__population_projections') }}
        where sex = 'all' or age_band = 'all'
    ) s
    cross join (select count(*) as n from published) p
    where s.n <> p.n

    union all
    select expected.place_type, 'expected ' || expected.n || ' places and years, found '
           || count(t.place_id)
    from (values ('country', 30), ('province', 42), ('district', 462)) as expected (place_type, n)
    left join totals t using (place_type)
    group by expected.place_type, expected.n
    having count(t.place_id) <> expected.n

    union all
    select 'scenarios', 'Nepal has ' || count(*) || ' high and low years, expected 60'
    from published
    where place_type = 'country'
      and dimension_key in (
          'age_band=all|projection_scenario=high|sex=all',
          'age_band=all|projection_scenario=low|sex=all'
      )
    having count(*) <> 60

    union all
    select t.place_id || ' ' || t.year, 'ages sum to ' || sum(a.persons) || ', not ' || t.persons
    from totals t
    inner join published a
        on a.place_id = t.place_id and a.year = t.year
       and a.dimension_key like '%scenario=medium|sex=all'
       and a.dimension_key not like 'age_band=all|%'
    group by t.place_id, t.year, t.persons
    having abs(sum(a.persons) - t.persons) > 2 or count(*) <> 17

    union all
    select parent.place_id || ' ' || parent.year,
           'parts sum to ' || sum(child.persons) || ', not ' || parent.persons
    from totals parent
    inner join totals child
        on child.parent_place_id = parent.place_id and child.year = parent.year
    group by parent.place_id, parent.year, parent.persons
    having abs(sum(child.persons) - parent.persons) > 2

    union all
    select 'Nepal ' || e.year || ' ' || e.scenario, 'is not ' || e.persons
    from (values
        (2026, 'medium', 30034040), (2051, 'medium', 33536989),
        (2051, 'high', 34485224), (2051, 'low', 30436189)
    ) as e (year, scenario, persons)
    left join published p
        on p.place_type = 'country' and p.year = e.year
       and p.dimension_key = 'age_band=all|projection_scenario=' || e.scenario || '|sex=all'
    -- Annexes 5 and 6 round Nepal's medium total one person apart.
    where p.persons is null or abs(p.persons - e.persons) > 1

    union all
    select t.place_id, 'grew ' || round(100 * (power(t.persons / c.value_numeric, 0.2) - 1), 2)
           || '% a year since the census'
    from totals t
    inner join {{ ref('observations') }} c
        on c.place_id = t.place_id and c.dataset_id = 'nso-nphc-2021'
       and c.indicator_id = 'population'
       and c.dimension_key = 'residence_type=all|sex=all'
    where t.year = 2026
      and abs(power(t.persons / c.value_numeric, 0.2) - 1) > 0.04
)

select * from gaps
