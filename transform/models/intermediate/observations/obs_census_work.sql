/*
  People who worked in the year before the census, by industry and by
  employment status, each by sex. Not the usual-activity table's population:
  that one counts 10,270,447 usually employed, and these count everyone who
  worked at all, 14,983,310. The two must not be divided by each other.
*/

with census_workers as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population_by_' || a.dimension_id           as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := a.dimension_id, member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_workers') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
),

-- Private households by a woman's ownership of the house or land.
census_female_property as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'households_by_female_property'              as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.households as double)                 as value_numeric,
        cast(null as varchar)                        as value_text,
        'households'                                 as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'female_property', member_id := a.member_id)]
                                                     as dimensions
    from {{ ref('stg_nso__census_female_property') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
)

select * from census_workers
union all by name
select * from census_female_property
