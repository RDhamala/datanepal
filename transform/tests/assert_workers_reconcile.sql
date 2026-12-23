{{ config(severity = 'error', error_if = '>0') }}

/*
  Industry and employment status describe the same people, and reconcile.

  1. Within a place and sex, members sum to member 'all'.
  2. Male plus female is 'all' for every member.
  3. Districts sum to their province and provinces to Nepal, every member.
  4. Each district equals its local units plus its institutional row, so a
     local unit that failed to join shows up as exactly its own count.
  5. National figures are NSO's: 14,983,310 people worked, 8,586,563 of them in
     agriculture, 4,292,571 as employees. The members are checked as well as the
     total, because two swapped categories would still sum.
  6. Both tables give the same total for every place and sex. They are separate
     files, so this catches a table that lost or gained people.
  7. No more people worked than live in the place aged 10 and over, the
     usual-activity table's total.
  8. Every local unit has both indicators: 753 places each.
*/

with obs as (
    select
        o.indicator_id, o.place_id, p.parent_place_id, p.admin_level,
        s.member_id as sex, m.member_id, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id and m.dimension_id <> 'sex'
    where o.indicator_id in (
        'population_by_industry', 'population_by_employment_status',
        'population_by_economic_activity'
    )
),

workers as (
    select * from obs where indicator_id <> 'population_by_economic_activity'
),

totals as (
    select indicator_id, place_id, sex, value_numeric from obs where member_id = 'all'
),

partition_gaps as (
    select
        indicator_id, place_id, 'members do not sum to all: ' || sex as problem,
        sum(case when member_id <> 'all' then value_numeric end)
            - max(case when member_id = 'all' then value_numeric end) as difference
    from workers
    group by indicator_id, place_id, sex
    having sum(case when member_id <> 'all' then value_numeric end)
        is distinct from max(case when member_id = 'all' then value_numeric end)
),

sex_gaps as (
    select
        indicator_id, place_id, 'male + female is not all: ' || member_id,
        sum(case when sex <> 'all' then value_numeric end)
            - max(case when sex = 'all' then value_numeric end)
    from workers
    group by indicator_id, place_id, member_id
    having sum(case when sex <> 'all' then value_numeric end)
        is distinct from max(case when sex = 'all' then value_numeric end)
),

children as (
    select indicator_id, parent_place_id as place_id, sex, member_id,
           sum(value_numeric) as child_total
    from workers
    where admin_level in (1, 2)
    group by all
),

hierarchy_gaps as (
    select
        w.indicator_id, w.place_id,
        'parent is not the sum of its children: ' || w.sex || '/' || w.member_id,
        c.child_total - w.value_numeric
    from workers w
    left join children c using (indicator_id, place_id, sex, member_id)
    where w.admin_level in (0, 1)
      and c.child_total is distinct from w.value_numeric
),

-- Staging still holds the institutional rows the observations drop.
district_gaps as (
    select
        table_id, district_name,
        'district is not its local units plus institutions: ' || sex || '/' || member_id,
        sum(case when level <> 'district' then persons end)
            - max(case when level = 'district' then persons end)
    from {{ ref('stg_nso__census_workers') }}
    where level in ('district', 'local', 'institutional')
    group by table_id, district_name, sex, member_id
    having sum(case when level <> 'district' then persons end)
        is distinct from max(case when level = 'district' then persons end)
        or count(case when level = 'institutional' then 1 end) <> 1
),

expected(indicator_id, member_id, value) as (
    values
        ('population_by_industry', 'all', 14983310),
        ('population_by_industry', 'agriculture', 8586563),
        ('population_by_industry', 'trade_repair', 1877469),
        ('population_by_industry', 'construction', 1215063),
        ('population_by_employment_status', 'all', 14983310),
        ('population_by_employment_status', 'employee', 4292571),
        ('population_by_employment_status', 'own_account', 8292045)
),

national_gaps as (
    select
        e.indicator_id, null, 'national ' || e.member_id || ' is not ' || e.value,
        coalesce(w.value_numeric, 0) - e.value
    from expected e
    left join workers w
        on w.indicator_id = e.indicator_id and w.member_id = e.member_id
       and w.admin_level = 0 and w.sex = 'all'
    where w.value_numeric is distinct from e.value
),

table_gaps as (
    select
        i.indicator_id, i.place_id, 'the two work tables disagree: ' || i.sex,
        i.value_numeric - s.value_numeric
    from totals i
    left join totals s
        on s.indicator_id = 'population_by_employment_status'
       and s.place_id = i.place_id and s.sex = i.sex
    where i.indicator_id = 'population_by_industry'
      and i.value_numeric is distinct from s.value_numeric
),

base_gaps as (
    select
        i.indicator_id, i.place_id, 'more workers than people aged 10 and over: ' || i.sex,
        i.value_numeric - a.value_numeric
    from totals i
    left join totals a
        on a.indicator_id = 'population_by_economic_activity'
       and a.place_id = i.place_id and a.sex = i.sex
    where i.indicator_id = 'population_by_industry'
      and (a.value_numeric is null or i.value_numeric > a.value_numeric)
),

coverage_gaps as (
    select
        i.indicator_id, null,
        'local units with data: ' || count(distinct w.place_id) || ' of 753',
        count(distinct w.place_id) - 753
    from (values ('population_by_industry'), ('population_by_employment_status')) i(indicator_id)
    left join workers w on w.indicator_id = i.indicator_id and w.admin_level = 3
    group by i.indicator_id
    having count(distinct w.place_id) <> 753
)

select * from partition_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from table_gaps
union all select * from base_gaps
union all select * from coverage_gaps
