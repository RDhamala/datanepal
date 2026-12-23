/*
  NSO's population projections for the 753 local governments, to 2036.

  An indicator of its own, beside `projected_population`: these figures leave
  out people in institutions, so a district's local governments do not sum to
  its projection, and one name for both would invite that sum.

  NSO's figures run to 2051 and stop here at 2036. The model carries each
  place's recent migration forward unchanged, and in small places that
  compounds: by 2051 it has 145 of the 753 losing over 40% of their people from
  2021, against 29 by 2036. The report itself asks for caution with local
  figures, more so further ahead. The later years stay in staging.

  Dated in November, as in obs_population_projections.
*/

with located as (
    select s.year, s.persons, pl.place_id
    from {{ ref('stg_nso__local_population_projections') }} s
    inner join {{ ref('stg_nso__census_population') }} c
        on c.level = 'local'
       and c.district_name = s.district_name
       and c.raw_name = s.local_name
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = 'local'
       and pl.district_name = c.district_name
       and pl.base_name = c.base_name
       and pl.unit_type = c.unit_type
    where s.year in (2026, 2031, 2036)
)

select
    'nso-local-projections-2021-2051'  as dataset_id,
    'projected_household_population'   as indicator_id,
    place_id,
    make_date(year, 11, 25)            as period_start,
    make_date(year, 11, 25)            as period_end,
    'instant'                          as period_type,
    cast(persons as double)            as value_numeric,
    cast(null as varchar)              as value_text,
    'persons'                          as unit_id,
    'projection'                       as status,
    [
        struct_pack(dimension_id := 'projection_scenario', member_id := 'medium'),
        struct_pack(dimension_id := 'sex', member_id := 'all')
    ] as dimensions
from located
