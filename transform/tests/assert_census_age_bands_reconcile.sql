{{ config(severity = 'error', error_if = '>0') }}

/*
  Census age bands reconcile against themselves, against their hierarchy,
  against a different NSO file, and against NSO's published figures.

  This is the table whose shape produced the project's founding lesson: the
  COD-PS ingest dropped 262,948 people over 80 because a regex expected a
  different spelling of the top band, and every internal consistency check
  passed. So the checks here anchor on externally known values, and the fold
  of NSO's four oldest groups into '80+' is asserted against the published
  sum of those groups, not against our own arithmetic.

  1. Male plus female is 'all' for every place and band.
  2. Districts sum to their province and provinces to Nepal, every band and
     sex. (Districts do not sum from their local units in observations: the
     institutional population is inside the district rows and no local
     unit's. That identity is checked from staging, which keeps the
     institutional rows the observations drop.)
  3. Each district equals its local units plus its institutional row, every
     band and sex.
  4. The national bands sum to 29,164,578, and the national '80+' band is
     exactly the sum NSO publishes for 80-84, 85-89, 90-94 and 95+:
     287,523 in all, 135,204 male, 152,319 female.
  5. In every local unit, the bands sum to the census household population
     from the XLSX tables (Indv01) -- different file, different format, the
     same people. In every district, they sum to its total population,
     institutional residents included.
  6. All 753 local units carry bands, and every covered place carries
     exactly 51 rows: 17 bands by 3 sexes.
*/

with obs as (
    select
        o.place_id,
        p.parent_place_id,
        p.admin_level,
        s.member_id as sex,
        b.member_id as band,
        o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    inner join {{ ref('observation_dimensions') }} b
        on b.observation_id = o.observation_id and b.dimension_id = 'age_band'
    where o.indicator_id = 'population'
      and o.dataset_id = 'nso-nphc-2021'
),

sex_gaps as (
    select
        place_id,
        'male + female is not all: ' || band as problem,
        sum(case when sex in ('male', 'female') then value_numeric end)
            - max(case when sex = 'all' then value_numeric end) as difference
    from obs
    group by place_id, band
    having sum(case when sex in ('male', 'female') then value_numeric end)
        is distinct from max(case when sex = 'all' then value_numeric end)
),

children as (
    select parent_place_id as place_id, sex, band,
           sum(value_numeric) as child_total
    from obs
    where admin_level in (1, 2)
    group by all
),

hierarchy_gaps as (
    select
        o.place_id,
        'parent is not the sum of its children: ' || o.sex || '/' || o.band,
        c.child_total - o.value_numeric
    from obs o
    left join children c using (place_id, sex, band)
    where o.admin_level in (0, 1)
      and c.child_total is distinct from o.value_numeric
),

-- Staging still holds the institutional rows the observations drop.
staged as (
    select district_name, level, sex, age_band, persons
    from {{ ref('stg_nso__census_age_sex') }}
    where level in ('district', 'local', 'institutional')
      and age_band != 'all'
),

district_gaps as (
    select
        district_name as place_id,
        'district is not its local units plus institutions: '
            || sex || '/' || age_band,
        sum(case when level <> 'district' then persons end)
            - max(case when level = 'district' then persons end)
    from staged
    group by district_name, sex, age_band
    having sum(case when level <> 'district' then persons end)
        is distinct from max(case when level = 'district' then persons end)
        or count(case when level = 'institutional' then 1 end) <> 1
),

national as (
    select sex, sum(value_numeric) as total,
           sum(value_numeric) filter (where band = '80+') as over_80
    from obs
    where admin_level = 0
    group by sex
),

expected(sex, total, over_80) as (
    values
        ('all',    29164578.0, 287523.0),
        ('male',   14253551.0, 135204.0),
        ('female', 14911027.0, 152319.0)
),

national_gaps as (
    select
        cast(null as varchar),
        'national ' || e.sex || ' bands sum to ' || coalesce(n.total, 0)
            || ', 80+ is ' || coalesce(n.over_80, 0),
        coalesce(n.total, 0) - e.total
    from expected e
    left join national n using (sex)
    where n.total is distinct from e.total
       or n.over_80 is distinct from e.over_80
),

census_population as (
    select o.place_id, o.dimension_key, o.value_numeric
    from {{ ref('observations') }} o
    where o.indicator_id = 'population'
      and o.dataset_id = 'nso-nphc-2021'
      and o.dimension_key in (
          -- A local unit's census population is its household residents; a
          -- district's includes its institutional residents, and so do the
          -- district rows of the age table.
          'residence_type=household|sex=all',
          'residence_type=all|sex=all'
      )
),

band_sums as (
    select place_id, admin_level, sum(value_numeric) as banded_total
    from obs
    where sex = 'all'
    group by place_id, admin_level
),

cross_file_gaps as (
    select
        b.place_id,
        'bands do not sum to the census population',
        b.banded_total - c.value_numeric
    from band_sums b
    inner join census_population c
        on c.place_id = b.place_id
       and c.dimension_key = case
           when b.admin_level = 3 then 'residence_type=household|sex=all'
           else 'residence_type=all|sex=all'
       end
    where b.admin_level in (2, 3)
      and b.banded_total is distinct from c.value_numeric
),

coverage_gaps as (
    select
        cast(null as varchar),
        'local units with bands: ' || count(distinct place_id) || ' of 753',
        count(distinct place_id) - 753
    from obs
    where admin_level = 3
    having count(distinct place_id) <> 753
),

shape_gaps as (
    select
        place_id,
        'place carries ' || count(*) || ' band rows, expected 51',
        count(*) - 51
    from obs
    group by place_id
    having count(*) <> 51
)

select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from cross_file_gaps
union all select * from coverage_gaps
union all select * from shape_gaps
