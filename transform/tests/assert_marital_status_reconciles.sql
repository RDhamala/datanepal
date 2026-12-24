{{ config(severity = 'error', error_if = '>0') }}

/*
  Marital status covers everyone aged 10 and over, and reconciles.

  1. In every place and for each sex, the total is the census population aged
     10 and over from the age table (Indv04), a separate file.
  2. Within a place and sex, the five statuses sum to 'all'.
  3. Male plus female is 'all' for every status.
  4. Districts sum to their province and provinces to Nepal, every status.
  5. Each district equals its local units plus its institutional row.
  6. National figures are NSO's, every status for each sex, so two swapped
     columns cannot pass by still summing.
  7. All 753 local units have figures.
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
        on m.observation_id = o.observation_id and m.dimension_id = 'marital_status'
    where o.indicator_id = 'population_by_marital_status'
),

population as (
    select o.place_id, s.member_id as sex, sum(o.value_numeric) as persons
    from {{ ref('observations') }} o
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} a
        on a.observation_id = o.observation_id and a.dimension_id = 'age_band'
    where o.indicator_id = 'population'
      and o.dataset_id = 'nso-nphc-2021'
      and a.member_id not in ('0-4', '5-9')
    group by all
),

cohort_gaps as (
    select
        coalesce(o.place_id, p.place_id) as place_id,
        'not the population aged 10 and over: ' || coalesce(o.sex, p.sex) as problem,
        o.value_numeric - p.persons as difference
    from (select * from obs where member_id = 'all') o
    full join population p on p.place_id = o.place_id and p.sex = o.sex
    where o.value_numeric is distinct from p.persons
),

partition_gaps as (
    select
        place_id, 'categories do not sum to all: ' || sex as problem,
        sum(case when member_id <> 'all' then value_numeric end)
            - max(case when member_id = 'all' then value_numeric end) as difference
    from obs
    group by place_id, sex
    having sum(case when member_id <> 'all' then value_numeric end)
        is distinct from max(case when member_id = 'all' then value_numeric end)
),

sex_gaps as (
    select
        place_id, 'male + female is not all: ' || member_id,
        sum(case when sex <> 'all' then value_numeric end)
            - max(case when sex = 'all' then value_numeric end)
    from obs
    group by place_id, member_id
    having sum(case when sex <> 'all' then value_numeric end)
        is distinct from max(case when sex = 'all' then value_numeric end)
),

children as (
    select parent_place_id as place_id, sex, member_id, sum(value_numeric) as child_total
    from obs
    where admin_level in (1, 2)
    group by all
),

hierarchy_gaps as (
    select
        o.place_id, 'parent is not the sum of its children: ' || o.sex || '/' || o.member_id,
        c.child_total - o.value_numeric
    from obs o
    left join children c using (place_id, sex, member_id)
    where o.admin_level in (0, 1)
      and c.child_total is distinct from o.value_numeric
),

-- Staging still holds the institutional rows the observations drop.
district_gaps as (
    select
        district_name,
        'district is not its local units plus institutions: ' || sex || '/' || member_id,
        sum(case when level <> 'district' then persons end)
            - max(case when level = 'district' then persons end)
    from {{ ref('stg_nso__census_marital_status') }}
    where level in ('district', 'local', 'institutional')
    group by district_name, sex, member_id
    having sum(case when level <> 'district' then persons end)
        is distinct from max(case when level = 'district' then persons end)
        or count(case when level = 'institutional' then 1 end) <> 1
),

expected(sex, member_id, value) as (
    values ('all', 'all', 23958868),
           ('all', 'never_married', 7935998),
           ('all', 'married', 14809294),
           ('all', 'widowed', 1081155),
           ('all', 'divorced', 37139),
           ('all', 'separated', 95282),
           ('male', 'all', 11519621),
           ('male', 'never_married', 4402962),
           ('male', 'married', 6810042),
           ('male', 'widowed', 255008),
           ('male', 'divorced', 15852),
           ('male', 'separated', 35757),
           ('female', 'all', 12439247),
           ('female', 'never_married', 3533036),
           ('female', 'married', 7999252),
           ('female', 'widowed', 826147),
           ('female', 'divorced', 21287),
           ('female', 'separated', 59525)
),

national_gaps as (
    select
        null, 'national ' || e.sex || '/' || e.member_id || ' is not ' || e.value,
        coalesce(o.value_numeric, 0) - e.value
    from expected e
    left join obs o
        on o.member_id = e.member_id and o.sex = e.sex and o.admin_level = 0
    where o.value_numeric is distinct from e.value
),

coverage_gaps as (
    select
        null, 'local units with data: ' || count(distinct place_id) || ' of 753',
        count(distinct place_id) - 753
    from obs
    where admin_level = 3
    having count(distinct place_id) <> 753
)

select * from cohort_gaps
union all select * from partition_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from coverage_gaps
