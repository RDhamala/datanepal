/*
  NSO's population projections for Nepal, 7 provinces and 77 districts.

  An indicator of its own, not later years of `population`: that one is the
  census count, and everything that picks a place's latest population would
  otherwise pick a projection. UNFPA's 2023 figures are older work from another
  base and stay held from pages (cod-ps-npl).

  Each figure is for November, five or more years after a census taken in
  November 2021, so it carries the census's date in its own year.

  Published: every age band for both sexes together, and each sex for all ages.
  Age by sex is loaded and not published until something draws it.
*/

with located as (
    select s.*, pl.place_id
    from {{ ref('stg_nso__population_projections') }} s
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = s.level
       and (s.level = 'country' or pl.base_name = coalesce(s.district_name, s.province_name))
    where s.sex = 'all' or s.age_band = 'all'
)

select
    'nso-projections-2021-2051'      as dataset_id,
    'projected_population'           as indicator_id,
    place_id,
    make_date(year, 11, 25)          as period_start,
    make_date(year, 11, 25)          as period_end,
    'instant'                        as period_type,
    cast(persons as double)          as value_numeric,
    cast(null as varchar)            as value_text,
    'persons'                        as unit_id,
    'projection'                     as status,
    [
        struct_pack(dimension_id := 'age_band', member_id := age_band),
        struct_pack(dimension_id := 'projection_scenario', member_id := scenario),
        struct_pack(dimension_id := 'sex', member_id := sex)
    ] as dimensions
from located
