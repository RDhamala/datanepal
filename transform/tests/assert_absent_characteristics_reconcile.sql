{{ config(severity = 'error', error_if = '>0') }}

/*
  Absent population by destination and by reason reconcile four ways, for
  both partitions:

  1. Within a place and sex, the members sum to member 'all'.
  2. Within a place and member, female + male = all.
  3. Each parent equals the sum of its children, every member and sex.
  4. Cross-file: member 'all' equals absent_population_abroad (Hhld18) in
     EVERY place and for every sex, national 2,190,592 included. Three files
     -- Hhld18, Hhld19, Hhld20 -- count the same people, and this is what
     makes that an identity rather than a hope.
  5. All 753 local units are covered.
*/

with obs as (
    select
        o.indicator_id,
        o.place_id,
        p.parent_place_id,
        p.admin_level,
        s.member_id as sex,
        m.member_id as member_id,
        o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id
       and m.dimension_id in ('absence_country', 'absence_reason')
    where o.indicator_id in (
        'absent_population_by_country', 'absent_population_by_reason'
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
        'female + male is not all: ' || member_id as problem,
        sum(case when sex in ('female', 'male') then value_numeric end)
            - max(case when sex = 'all' then value_numeric end) as difference
    from obs
    group by indicator_id, place_id, member_id
    having sum(case when sex in ('female', 'male') then value_numeric end)
        is distinct from max(case when sex = 'all' then value_numeric end)
),

children as (
    select indicator_id, parent_place_id as place_id, sex, member_id,
           sum(value_numeric) as child_total
    from obs
    where admin_level > 0
    group by indicator_id, parent_place_id, sex, member_id
),

hierarchy_gaps as (
    select
        o.indicator_id, o.place_id,
        'parent is not the sum of its children: ' || o.sex || '/' || o.member_id
            as problem,
        c.child_total - o.value_numeric as difference
    from obs o
    left join children c
        on c.indicator_id = o.indicator_id
       and c.place_id = o.place_id
       and c.sex = o.sex
       and c.member_id = o.member_id
    where o.admin_level < 3
      and c.child_total is distinct from o.value_numeric
),

-- Hhld18, already published and already reconciled to NSO's 2,190,592.
hhld18 as (
    select o.place_id, d.member_id as sex, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('observation_dimensions') }} d
        on d.observation_id = o.observation_id and d.dimension_id = 'sex'
    where o.indicator_id = 'absent_population_abroad'
),

cross_file_gaps as (
    select
        o.indicator_id, o.place_id,
        'member all differs from absent_population_abroad: ' || o.sex as problem,
        o.value_numeric - h.value_numeric as difference
    from obs o
    inner join hhld18 h
        on h.place_id = o.place_id and h.sex = o.sex
    where o.member_id = 'all'
      and o.value_numeric <> h.value_numeric
),

coverage_gaps as (
    select
        indicator_id, cast(null as varchar),
        'local units covered: ' || count(distinct place_id) || ' of 753',
        count(distinct place_id) - 753
    from obs
    where admin_level = 3
    group by indicator_id
    having count(distinct place_id) <> 753
)

select * from partition_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from cross_file_gaps
union all select * from coverage_gaps
