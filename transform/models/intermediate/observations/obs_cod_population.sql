with population as (
    select
        'cod-ps-npl'                                as dataset_id,
        'population'                                as indicator_id,
        p.place_id,
        -- COD-PS publishes calendar-year estimates.
        make_date(s.year, 1, 1)                     as period_start,
        make_date(s.year, 12, 31)                   as period_end,
        'year'                                      as period_type,
        cast(s.population as double)                as value_numeric,
        cast(null as varchar)                       as value_text,
        'persons'                                   as unit_id,
        -- Everything after the 2021 census is a projection, and saying so is
        -- the difference between a usable figure and a misleading one.
        case when s.year <= 2021 then 'actual' else 'projection' end as status,
        s.sex,
        s.age_band
    from {{ ref('stg_hdx__population') }} s
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = s.place_pcode
    inner join {{ ref('int_places') }} p on p.place_id = pi.place_id
),

population_shaped as (
    select
        dataset_id, indicator_id, place_id,
        period_start, period_end, period_type,
        value_numeric, value_text, unit_id, status,
        -- Dimension members, ordered canonically so the fingerprint is stable.
        [
            struct_pack(dimension_id := 'sex',       member_id := sex),
            struct_pack(dimension_id := 'age_band',  member_id := age_band)
        ] as dimensions
    from population
)

select * from population_shaped
