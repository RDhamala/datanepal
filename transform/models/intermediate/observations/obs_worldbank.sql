with economy as (
    select
        'worldbank-npl'                             as dataset_id,
        s.indicator_id,
        p.place_id,
        make_date(s.year, 1, 1)                     as period_start,
        make_date(s.year, 12, 31)                   as period_end,
        'year'                                      as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        s.unit_id,
        s.status,
        -- No dimensions: a national annual rate is fully identified by
        -- indicator, place, and period. This is the case the previous schema
        -- could not express without meaningless nulls in sex and age_band.
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('stg_worldbank__indicators') }} s
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'iso_3166_1_alpha2' and pi.id_value = s.country_code
    inner join {{ ref('int_places') }} p on p.place_id = pi.place_id

    -- WDI stopped returning Nepal's 2017–2025 calendar-year CPI in December
    -- 2026. Retain only those previously published years at their original
    -- vintage. Live rows always take precedence. No other gap is filled.
    union all
    select
        h.dataset_id, h.indicator_id, h.place_id, h.period_start, h.period_end,
        h.period_type, h.value_numeric, h.value_text, h.unit_id, h.status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from read_parquet('../history/*/*.parquet') h
    where h.is_current
      and h.dataset_id = 'worldbank-npl'
      and h.indicator_id = 'cpi_inflation_annual'
      and h.period_type = 'year' and h.unit_id = 'percent'
      and h.dimension_key = 'none' and h.value_numeric is not null
      and year(h.period_start) between 2017 and 2025
      and not exists (
          select 1 from {{ ref('stg_worldbank__indicators') }} w
          where w.indicator_id = h.indicator_id and w.year = year(h.period_start)
      )
      and not exists (
          select 1 from {{ ref('expected_withdrawals') }} e
          where e.dataset_id = h.dataset_id and e.indicator_id = h.indicator_id
            and (e.period_start is null or e.period_start = h.period_start)
      )
)

select * from economy
