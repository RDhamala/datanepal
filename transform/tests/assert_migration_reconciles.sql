{{ config(severity = 'error', error_if = '>0') }}

/*
  Birthplace, last home, origin, reason and years since the move reconcile.

  1. Within a place, sex and table, members sum to member 'all'.
  2. Male plus female is 'all' for every member published by sex.
  3. Districts sum to their province and provinces to Nepal, every member.
  4. Each district equals its local units plus its institutional row, for every
     NSO column, so a local unit that failed to join shows up as its own count.
  5. National figures are NSO's. Members are checked as well as totals, because
     two swapped categories would still sum.
  6. The three tables about movers have one total, and it equals the people
     whose last home was elsewhere in Nepal, in every place. They are separate
     files, so this catches a table that lost or gained people.
  7. Birthplace and last home both cover the census population of the place.
  8. The published rate is that count over the population.
  9. Every indicator covers 753 local units.
*/

with obs as (
    select
        o.indicator_id, o.place_id, p.parent_place_id, p.admin_level,
        coalesce(s.member_id, 'all') as sex, m.member_id, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    left join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id and m.dimension_id <> 'sex'
    where o.indicator_id in (
        'population_by_former_home', 'population_by_birthplace',
        'movers_by_former_province', 'movers_by_reason', 'movers_by_length_of_stay'
    )
),

totals as (
    select indicator_id, place_id, admin_level, sex, value_numeric
    from obs where member_id = 'all'
),

moved as (
    select place_id, sex, sum(value_numeric) as value_numeric
    from obs
    where indicator_id = 'population_by_former_home'
      and member_id in ('same_district', 'other_district')
    group by place_id, sex
),

partition_gaps as (
    select
        indicator_id, place_id, 'members do not sum to all: ' || sex as problem,
        sum(value_numeric) filter (where member_id <> 'all')
            - max(value_numeric) filter (where member_id = 'all') as difference
    from obs
    group by indicator_id, place_id, sex
    having sum(value_numeric) filter (where member_id <> 'all')
        is distinct from max(value_numeric) filter (where member_id = 'all')
),

sex_gaps as (
    select
        indicator_id, place_id, 'male + female is not all: ' || member_id,
        sum(value_numeric) filter (where sex <> 'all')
            - max(value_numeric) filter (where sex = 'all')
    from obs
    where indicator_id in ('population_by_former_home', 'movers_by_reason')
    group by indicator_id, place_id, member_id
    having sum(value_numeric) filter (where sex <> 'all')
        is distinct from max(value_numeric) filter (where sex = 'all')
),

children as (
    select indicator_id, parent_place_id as place_id, sex, member_id,
           sum(value_numeric) as child_total
    from obs
    where admin_level in (1, 2)
    group by all
),

hierarchy_gaps as (
    select
        o.indicator_id, o.place_id,
        'parent is not the sum of its children: ' || o.sex || '/' || o.member_id,
        c.child_total - o.value_numeric
    from obs o
    left join children c using (indicator_id, place_id, sex, member_id)
    where o.admin_level in (0, 1)
      and c.child_total is distinct from o.value_numeric
),

-- Staging still holds the institutional rows the observations drop.
district_gaps as (
    select
        dimension_id, district_name,
        'district is not its local units plus institutions: ' || sex || '/' || member_id,
        sum(persons) filter (where level <> 'district')
            - max(persons) filter (where level = 'district')
    from {{ ref('stg_nso__census_migration') }}
    where level in ('district', 'local', 'institutional')
    group by dimension_id, district_name, sex, member_id
    having sum(persons) filter (where level <> 'district')
        is distinct from max(persons) filter (where level = 'district')
        or count(*) filter (where level = 'institutional') <> 1
),

expected(indicator_id, member_id, value) as (
    values
        ('population_by_former_home', 'all', 29164578),
        ('population_by_former_home', 'same_local_unit', 19823170),
        ('population_by_former_home', 'same_district', 3136989),
        ('population_by_former_home', 'other_district', 5300101),
        ('population_by_former_home', 'abroad', 904318),
        ('population_by_birthplace', 'all', 29164578),
        ('population_by_birthplace', 'same_local_unit', 20117395),
        ('population_by_birthplace', 'elsewhere_in_nepal', 8302938),
        ('population_by_birthplace', 'abroad', 734663),
        ('movers_by_former_province', 'all', 8437090),
        ('movers_by_former_province', 'bagmati', 1969599),
        ('movers_by_former_province', 'karnali', 438383),
        ('movers_by_reason', 'all', 8437090),
        ('movers_by_reason', 'marriage', 3156402),
        ('movers_by_reason', 'work', 1330653),
        ('movers_by_length_of_stay', 'all', 8437090),
        ('movers_by_length_of_stay', 'under_1', 284093)
),

national_gaps as (
    select
        e.indicator_id, null, 'national ' || e.member_id || ' is not ' || e.value,
        coalesce(o.value_numeric, 0) - e.value
    from expected e
    left join obs o
        on o.indicator_id = e.indicator_id and o.member_id = e.member_id
       and o.admin_level = 0 and o.sex = 'all'
    where o.value_numeric is distinct from e.value
),

mover_gaps as (
    select
        t.indicator_id, t.place_id, 'movers differ from the last-home table: ' || t.sex,
        t.value_numeric - m.value_numeric
    from totals t
    left join moved m using (place_id, sex)
    where t.indicator_id like 'movers_by_%'
      and t.value_numeric is distinct from m.value_numeric
),

population as (
    select o.place_id, max(o.value_numeric) as value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p using (place_id)
    where o.dataset_id = 'nso-nphc-2021' and o.indicator_id = 'population'
      and o.dimension_key = case when p.admin_level = 3 then 'residence_type=household|sex=all'
                                 else 'residence_type=all|sex=all' end
    group by o.place_id
),

population_gaps as (
    select
        t.indicator_id, t.place_id, 'total is not the census population',
        t.value_numeric - n.value_numeric
    from totals t
    left join population n using (place_id)
    where t.indicator_id like 'population_by_%' and t.sex = 'all'
      and t.value_numeric is distinct from n.value_numeric
),

rate_gaps as (
    select
        'moved_within_nepal_rate', m.place_id, 'rate is not movers over population: ' || m.sex,
        r.value_numeric - 100.0 * m.value_numeric / t.value_numeric
    from moved m
    inner join totals t
        on t.indicator_id = 'population_by_former_home'
       and t.place_id = m.place_id and t.sex = m.sex
    left join {{ ref('observations') }} r
        on r.indicator_id = 'moved_within_nepal_rate'
       and r.place_id = m.place_id and r.dimension_key = 'sex=' || m.sex
    where r.value_numeric is null
       or abs(r.value_numeric - 100.0 * m.value_numeric / t.value_numeric) > 1e-9
),

coverage_gaps as (
    select
        i.indicator_id, null,
        'local units with data: ' || count(distinct t.place_id) || ' of 753',
        count(distinct t.place_id) - 753
    from (select distinct indicator_id from expected) i
    left join totals t on t.indicator_id = i.indicator_id and t.admin_level = 3
    group by i.indicator_id
    having count(distinct t.place_id) <> 753
)

select * from partition_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from mover_gaps
union all select * from population_gaps
union all select * from rate_gaps
union all select * from coverage_gaps
