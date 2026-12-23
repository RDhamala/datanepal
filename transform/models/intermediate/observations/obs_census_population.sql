/* ------------------------------------------------------------ census 2021 */

/*
  NSO census population and households.

  Two things make this structurally unlike the UNFPA series above, and both are
  the point of adding it:

  It reaches local government, which no other source does -- 753 places that
  previously had geometry and a name but not a single statistic.

  It carries a `residence_type` dimension. Local-unit figures are household
  population; each district additionally reports institutional population
  (barracks, hostels, prisons, hospitals) belonging to no local unit. Without
  that dimension, districts would not equal the sum of their local units and
  every per-capita figure below district level would be quietly wrong by
  239,098 people nationally.
*/

with census_population_long as (
    select
        pl.place_id,
        pop.level,
        -- The census reference date. A census is an enumeration on a date, not
        -- a calendar-year average, but period_type 'year' keeps it comparable
        -- with the annual series it sits beside.
        case
            when pop.level = 'institutional' then 'institutional'
            when pop.level = 'local' then 'household'
            else 'all'
        end as residence_type,
        sex_col.sex,
        sex_col.value
    from {{ ref('stg_nso__census_population') }} pop
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = pop.level
       and coalesce(pl.district_name, '~') = coalesce(pop.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(pop.base_name, '~')
       -- unit_type is part of the key, not decoration: without it, two
       -- crosswalk rows differing only by type fan every observation out.
       and coalesce(pl.unit_type, '~') = coalesce(pop.unit_type, '~')
    cross join unnest([
        struct_pack(sex := 'all',    value := pop.population_total),
        struct_pack(sex := 'male',   value := pop.population_male),
        struct_pack(sex := 'female', value := pop.population_female)
    ]) as t(sex_col)
    where sex_col.value is not null
),

census_population_shaped as (
    select
        'nso-nphc-2021'                as dataset_id,
        'population'                   as indicator_id,
        place_id,
        date '2021-11-25'              as period_start,
        date '2021-11-25'              as period_end,
        'instant'                      as period_type,
        cast(value as double)          as value_numeric,
        cast(null as varchar)          as value_text,
        'persons'                      as unit_id,
        'actual'                       as status,
        [
            struct_pack(dimension_id := 'sex',            member_id := sex),
            struct_pack(dimension_id := 'residence_type', member_id := residence_type)
        ] as dimensions
    from census_population_long
),

census_households as (
    select
        'nso-nphc-2021'                          as dataset_id,
        'households'                             as indicator_id,
        pl.place_id,
        date '2021-11-25'                        as period_start,
        date '2021-11-25'                        as period_end,
        'instant'                                as period_type,
        cast(pop.households as double)           as value_numeric,
        cast(null as varchar)                    as value_text,
        'households'                             as unit_id,
        'actual'                                 as status,
        [
            struct_pack(
                dimension_id := 'residence_type',
                member_id := case
                    when pop.level = 'institutional' then 'institutional'
                    when pop.level = 'local' then 'household'
                    else 'all'
                end
            )
        ] as dimensions
    from {{ ref('stg_nso__census_population') }} pop
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = pop.level
       and coalesce(pl.district_name, '~') = coalesce(pop.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(pop.base_name, '~')
       -- unit_type is part of the key, not decoration: without it, two
       -- crosswalk rows differing only by type fan every observation out.
       and coalesce(pl.unit_type, '~') = coalesce(pop.unit_type, '~')
    where pop.households is not null
)

select * from census_population_shaped
union all by name
select * from census_households
