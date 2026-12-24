/*
  People aged 10 and over by marital status, and children aged 0 to 5 by
  whether their birth is registered, each by sex.
*/

with marital_status as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population_by_marital_status'               as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := 'marital_status', member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_marital_status') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
),

birth_registration as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population_by_birth_registration'           as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := 'birth_registration', member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_birth_registration') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
)

select * from marital_status
union all by name
select * from birth_registration
