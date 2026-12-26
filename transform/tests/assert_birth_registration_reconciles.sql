{{ config(severity = 'error', error_if = '>0') }}

/*
  Birth registration covers every child aged 0 to 5, and reconciles.

  1. In every place and for each sex, the table's children aged 0 to 4 are the
     census population aged 0 to 4 from the age table (Indv04), a separate
     file. Age 5 is checked nationally by the connector, against the school
     attendance table's age 5 (Indv20).
  2. Within a place and sex, registered and not registered sum to 'all'.
  3. Male plus female is 'all' for both statuses.
  4. Districts sum to their province and provinces to Nepal.
  5. Each district equals its local units plus its institutional row.
  6. National figures are NSO's, both statuses for each sex.
  7. All 753 local units have figures.

  The wards are reconciled with everything else, in
  assert_wards_reconcile_to_local_units.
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
        on m.observation_id = o.observation_id and m.dimension_id = 'birth_registration'
    where o.indicator_id = 'population_by_birth_registration'
),

-- Ages 0 to 4 of the table, by place and sex, against the age table's 0-4.
-- Staging is matched to places the way obs_census_civil_status matches it.
young as (
    select pl.place_id, b.sex, b.aged_0_to_4
    from {{ ref('stg_nso__census_birth_registration') }} b
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = b.level
       and coalesce(pl.district_name, '~') = coalesce(b.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(b.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(b.unit_type, '~')
    where b.member_id = 'all' and b.level <> 'institutional'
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
      and a.member_id = '0-4'
    group by all
),

cohort_gaps as (
    select
        coalesce(y.place_id, p.place_id) as place_id,
        'ages 0 to 4 are not the population aged 0 to 4: ' || coalesce(y.sex, p.sex) as problem,
        y.aged_0_to_4 - p.persons as difference
    from young y
    full join population p on p.place_id = y.place_id and p.sex = y.sex
    where y.aged_0_to_4 is distinct from p.persons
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
    from {{ ref('stg_nso__census_birth_registration') }}
    where level in ('district', 'local', 'institutional')
    group by district_name, sex, member_id
    having sum(case when level <> 'district' then persons end)
        is distinct from max(case when level = 'district' then persons end)
        or count(case when level = 'institutional' then 1 end) <> 1
),

expected(sex, member_id, value) as (
    values ('all', 'all', 3007648),
           ('all', 'registered', 2226715),
           ('all', 'not_registered', 780933),
           ('male', 'all', 1589674),
           ('male', 'registered', 1178017),
           ('male', 'not_registered', 411657),
           ('female', 'all', 1417974),
           ('female', 'registered', 1048698),
           ('female', 'not_registered', 369276)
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
