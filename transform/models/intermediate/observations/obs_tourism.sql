/* ------------------------------------------------------------- tourism */

/*
  MoCTCA's tourism statistics, all for Nepal. Arrivals carry the one dimension
  their table splits them by, with its 'all' member, so the total appears
  under entry_mode, nationality and visit_purpose alike and is never a bare
  row a sum could add twice. Arrivals by month are period_type 'month' with
  entry_mode=all.

  Protected areas are a dimension, not places: the protected_area places in
  the spine are the pieces of eleven areas that lie outside local units, one
  per district, and the source gives one figure for each whole area.

  Earnings reach dates through np_fiscal_years on an inner join, as for the
  NRB tables, so only fiscal years from 2075/76 are published.
*/

with s as (
    select * from {{ ref('stg_moctca__tourism') }}
),

nepal as (
    select place_id from {{ ref('int_place_identifiers') }}
    where id_system = 'ocha_pcode' and id_value = 'NP'
),

calendar as (
    select
        'moctca-tourism-statistics'                 as dataset_id,
        case s.measure
            when 'arrivals' then 'tourist_arrivals'
            when 'average_stay' then 'tourist_average_stay'
            when 'protected_area_visitors' then 'protected_area_foreign_visitors'
            when 'expedition_teams' then 'mountaineering_teams'
            when 'expedition_climbers' then 'mountaineering_climbers'
        end                                         as indicator_id,
        nepal.place_id,
        case when s.month is null then make_date(s.year, 1, 1)
             else make_date(s.year, s.month, 1) end as period_start,
        case when s.month is null then make_date(s.year, 12, 31)
             else last_day(make_date(s.year, s.month, 1)) end as period_end,
        case when s.month is null then 'year' else 'month' end as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        s.unit                                      as unit_id,
        'actual'                                    as status,
        case
            when s.breakdown is null
                then cast([] as struct(dimension_id varchar, member_id varchar)[])
            when s.sex is not null then [
                struct_pack(dimension_id := s.breakdown, member_id := s.member),
                struct_pack(dimension_id := 'sex', member_id := s.sex)
            ]
            else [struct_pack(dimension_id := s.breakdown, member_id := s.member)]
        end                                         as dimensions
    from s
    cross join nepal
    where s.measure <> 'tourism_earnings'
),

earnings as (
    select
        'moctca-tourism-statistics'                 as dataset_id,
        case s.unit when 'npr_mn' then 'tourism_earnings_npr'
                    when 'usd_mn' then 'tourism_earnings_usd' end as indicator_id,
        nepal.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.value * 1000000                           as value_numeric,
        cast(null as varchar)                       as value_text,
        case s.unit when 'npr_mn' then 'npr_current'
                    when 'usd_mn' then 'usd_current' end as unit_id,
        'actual'                                    as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from s
    inner join {{ ref('np_fiscal_years') }} fy on fy.fiscal_year = s.period
    cross join nepal
    where s.measure = 'tourism_earnings'
)

select * from calendar
union all
select * from earnings
