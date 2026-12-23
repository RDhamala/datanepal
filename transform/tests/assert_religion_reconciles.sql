{{ config(severity = 'error', error_if = '>0') }}

/*
  Census religion figures reconcile against themselves, their hierarchy, NSO's
  published figures and a different NSO file.

  1. Within a place and sex, the ten categories are all present and sum to
     'all'. The connector checks the raw row; this checks it survived staging
     and the crosswalk.
  2. Male plus female is 'all' for every category.
  3. Districts sum to their province and provinces to Nepal, and each district
     equals its local units plus its institutional row, for every sex and
     category. A local unit that failed to join would break this by exactly its
     own count.
  4. The national figures are NSO's published ones, all ten. Agreement alone
     would pass two swapped columns.
  5. Every place's total, by sex, equals the census population from Indv01.
     Local units compare with their household population.
  6. Coverage: 1 country, 7 provinces, 77 districts, 753 local units.
*/

with obs as (
    select
        o.place_id, p.parent_place_id, p.admin_level,
        s.member_id as sex, m.member_id, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id and m.dimension_id = 'religion'
    where o.indicator_id = 'population_by_religion'
),

partition_gaps as (
    select place_id, 'categories do not make the total: ' || sex as problem
    from obs
    group by place_id, sex
    having count(*) filter (where member_id <> 'all') <> 10
        or sum(value_numeric) filter (where member_id <> 'all')
           is distinct from sum(value_numeric) filter (where member_id = 'all')
),

sex_gaps as (
    select place_id, 'male + female is not all: ' || member_id
    from obs
    group by place_id, member_id
    having sum(value_numeric) filter (where sex in ('male', 'female'))
        is distinct from sum(value_numeric) filter (where sex = 'all')
),

children as (
    select parent_place_id as place_id, sex, member_id, sum(value_numeric) as child_total
    from obs
    where admin_level in (1, 2)
    group by all
),

hierarchy_gaps as (
    select o.place_id, 'not the sum of the level below: ' || o.sex || '/' || o.member_id
    from obs o
    left join children c using (place_id, sex, member_id)
    where o.admin_level in (0, 1) and c.child_total is distinct from o.value_numeric
),

-- Staging still holds the institutional rows the observations drop.
district_gaps as (
    select
        district_name,
        'district is not its local units plus institutions: ' || sex || '/' || member_id
    from {{ ref('stg_nso__census_religion') }}
    where level in ('district', 'local', 'institutional')
    group by district_name, sex, member_id
    having sum(persons) filter (where level <> 'district')
        is distinct from sum(persons) filter (where level = 'district')
        or count(*) filter (where level = 'institutional') <> 1
),

expected(member_id, value) as (
    values
        ('all', 29164578), ('hindu', 23677744), ('bouddha', 2393549),
        ('islam', 1483066), ('kirat', 924204), ('christian', 512313),
        ('prakriti', 102048), ('bon', 67223), ('jain', 2398),
        ('bahai', 537), ('sikha', 1496)
),

national_gaps as (
    select e.member_id, 'national figure is not NSO''s ' || e.value
    from expected e
    left join obs n
        on n.member_id = e.member_id and n.admin_level = 0 and n.sex = 'all'
    where n.value_numeric is distinct from e.value
),

census_population as (
    select o.place_id, s.member_id as sex, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    where o.indicator_id = 'population'
      and o.dataset_id = 'nso-nphc-2021'
      and o.dimension_key = 'residence_type='
          || (case when p.admin_level = 3 then 'household' else 'all' end)
          || '|sex=' || s.member_id
),

population_gaps as (
    select r.place_id, 'total differs from the census population: ' || r.sex
    from obs r
    left join census_population c using (place_id, sex)
    where r.member_id = 'all' and c.value_numeric is distinct from r.value_numeric
),

coverage_gaps as (
    select
        'level ' || e.admin_level,
        'places with religion figures: ' || count(distinct r.place_id)
    from (values (0, 1), (1, 7), (2, 77), (3, 753)) e(admin_level, places)
    left join obs r on r.admin_level = e.admin_level
    group by e.admin_level, e.places
    having count(distinct r.place_id) <> e.places
)

select * from partition_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from population_gaps
union all select * from coverage_gaps
