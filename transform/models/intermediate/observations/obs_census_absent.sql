/*
  Population absent abroad, by sex. People a household reports as its members
  who were abroad on census day -- not emigrants, since a household that left
  entirely reports nobody.
*/

with census_absent_population as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'absent_population_abroad'                   as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.absent_abroad as double)              as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'sex', member_id := a.sex)] as dimensions
    from {{ ref('stg_nso__census_absent_population') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

/*
  Where the absent population went, and why, by sex. Two partitions of the
  same 2,190,592 people absent_population_abroad counts, from Hhld19 and
  Hhld20. The destination is a region, not a country list -- NSO groups
  everything beyond India into SAARC, ASEAN, the Middle East and so on -- and
  its Nepali table title reads "country gone to", i.e. destination.
*/
census_absent_characteristics as (
    select
        'nso-nphc-2021'                              as dataset_id,
        case a.dimension_id
            when 'absence_country' then 'absent_population_by_country'
            when 'absence_reason'  then 'absent_population_by_reason'
        end                                          as indicator_id,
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
    from {{ ref('stg_nso__census_absent_characteristics') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
)

select * from census_absent_population
union all by name
select * from census_absent_characteristics
