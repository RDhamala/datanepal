{{ config(severity = 'error', error_if = '>0') }}

/*
  Population absent abroad reconciles: female + male = all in every place,
  every parent is the sum of its children, and Nepal is the 2,190,592 NSO
  reports. Same reasoning as assert_household_amenities_reconcile -- a local
  unit that failed to join shortens its district and nothing else.
*/

with obs as (
    select
        o.place_id,
        p.parent_place_id,
        p.admin_level,
        d.member_id as sex,
        o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} d
        on d.observation_id = o.observation_id and d.dimension_id = 'sex'
    where o.indicator_id = 'absent_population_abroad'
),

sex_gaps as (
    select place_id, 'female + male <> all' as problem,
           sum(case when sex <> 'all' then value_numeric end)
             - max(case when sex = 'all' then value_numeric end) as difference
    from obs
    group by place_id
    having sum(case when sex <> 'all' then value_numeric end)
        is distinct from max(case when sex = 'all' then value_numeric end)
),

children as (
    select parent_place_id as place_id, sex, sum(value_numeric) as child_total
    from obs
    where admin_level > 0
    group by parent_place_id, sex
),

hierarchy_gaps as (
    select o.place_id, 'parent is not the sum of its children: ' || o.sex,
           c.child_total - o.value_numeric
    from obs o
    left join children c on c.place_id = o.place_id and c.sex = o.sex
    where o.admin_level < 3
      and c.child_total is distinct from o.value_numeric
),

national_gaps as (
    select null, 'national absent abroad is not 2,190,592',
           coalesce(max(value_numeric), 0) - 2190592
    from obs
    where admin_level = 0 and sex = 'all'
    having max(value_numeric) is distinct from 2190592
)

select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from national_gaps
