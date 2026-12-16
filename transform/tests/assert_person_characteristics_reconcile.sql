{{ config(severity = 'error', error_if = '>0') }}

/*
  Census disability, educational attainment and economic activity reconcile
  against themselves, against their hierarchy, against NSO's published
  figures, and against a different NSO file.

  1. Within a place and sex, members sum to member 'all'. The connector checks
     the raw row; this checks it survived staging and the crosswalk.
  2. Male plus female is 'all' for every member. NSO publishes all three for
     disability and attainment, so this is a real check there; for economic
     activity 'all' is derived as the sum, and this proves the derivation.
  3. Districts sum to their province and provinces to Nepal, every member.
  4. Each district equals its local units plus its institutional row, every
     sex and member. Institutions belong to no local unit, so this is the
     identity that turns "local units sum to less than the district" from a
     silent shortfall into accounting. A local unit that failed to join would
     break it by exactly its own count.
  5. National totals are NSO's published figures: 29,164,578 people, 647,744
     of them with a disability (2.2%); 20,408,124 in the attainment table;
     23,958,868 aged 10 and over. Internal agreement alone would pass a load
     that lost the same district from every table.
  6. In every local unit, the disability table's total equals the census
     household population from the XLSX tables -- different files, different
     formats, the same people. Measured when written: 753 of 753 agree.
  7. Every local unit has all three indicators: 753 places each.
*/

with obs as (
    select
        o.indicator_id,
        o.place_id,
        p.parent_place_id,
        p.admin_level,
        s.member_id as sex,
        m.member_id,
        o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id and m.dimension_id <> 'sex'
    where o.indicator_id in (
        'population_by_disability', 'population_by_education_level',
        'population_by_economic_activity'
    )
),

partition_gaps as (
    select
        indicator_id, place_id,
        'members do not sum to all: ' || sex as problem,
        sum(case when member_id <> 'all' then value_numeric end)
            - max(case when member_id = 'all' then value_numeric end) as difference
    from obs
    group by indicator_id, place_id, sex
    having sum(case when member_id <> 'all' then value_numeric end)
        <> max(case when member_id = 'all' then value_numeric end)
        or max(case when member_id = 'all' then value_numeric end) is null
),

sex_gaps as (
    select
        indicator_id, place_id,
        'male + female is not all: ' || member_id,
        sum(case when sex in ('male', 'female') then value_numeric end)
            - max(case when sex = 'all' then value_numeric end)
    from obs
    group by indicator_id, place_id, member_id
    having sum(case when sex in ('male', 'female') then value_numeric end)
        is distinct from max(case when sex = 'all' then value_numeric end)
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
staged as (
    select table_id, district_name, level, sex, member_id, persons
    from {{ ref('stg_nso__census_person_characteristics') }}
    where level in ('district', 'local', 'institutional')
),

district_gaps as (
    select
        table_id as indicator_id, district_name as place_id,
        'district is not its local units plus institutions: ' || sex || '/' || member_id,
        sum(case when level <> 'district' then persons end)
            - max(case when level = 'district' then persons end)
    from staged
    group by table_id, district_name, sex, member_id
    having sum(case when level <> 'district' then persons end)
        is distinct from max(case when level = 'district' then persons end)
        or count(case when level = 'institutional' then 1 end) <> 1
),

expected(indicator_id, member_id, value) as (
    values
        ('population_by_disability', 'all', 29164578),
        ('population_by_disability', 'with_disability', 647744),
        ('population_by_education_level', 'all', 20408124),
        ('population_by_economic_activity', 'all', 23958868)
),

national as (
    select indicator_id, member_id, value_numeric from obs
    where admin_level = 0 and sex = 'all'
    union all
    select indicator_id, 'with_disability',
           sum(value_numeric) filter (where member_id not in ('all', 'none', 'not_stated'))
    from obs
    where admin_level = 0 and sex = 'all' and indicator_id = 'population_by_disability'
    group by indicator_id
),

national_gaps as (
    select
        e.indicator_id, null,
        'national ' || e.member_id || ' is not ' || e.value,
        coalesce(n.value_numeric, 0) - e.value
    from expected e
    left join national n using (indicator_id, member_id)
    where n.value_numeric is distinct from e.value
),

census_population as (
    select o.place_id, o.value_numeric
    from {{ ref('observations') }} o
    where o.indicator_id = 'population'
      and o.dataset_id = 'nso-nphc-2021'
      -- A local unit's census population is its household residents: the
      -- institutional population is published per district only.
      and o.dimension_key = 'residence_type=household|sex=all'
),

local_gaps as (
    select
        o.indicator_id, o.place_id,
        'disability total differs from census population in a local unit',
        o.value_numeric - c.value_numeric
    from obs o
    left join census_population c using (place_id)
    where o.admin_level = 3
      and o.indicator_id = 'population_by_disability'
      and o.sex = 'all' and o.member_id = 'all'
      and o.value_numeric is distinct from c.value_numeric
),

coverage_gaps as (
    select
        i.indicator_id, null,
        'local units with data: ' || count(distinct o.place_id) || ' of 753',
        count(distinct o.place_id) - 753
    from (values
        ('population_by_disability'), ('population_by_education_level'),
        ('population_by_economic_activity')
    ) i(indicator_id)
    left join obs o on o.indicator_id = i.indicator_id and o.admin_level = 3
    group by i.indicator_id
    having count(distinct o.place_id) <> 753
)

select * from partition_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from local_gaps
union all select * from coverage_gaps
