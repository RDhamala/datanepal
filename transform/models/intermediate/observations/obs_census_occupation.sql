/*
  People who worked in the year before the census, by occupation and sex. The
  same 14,983,310 people as industry and employment status (obs_census_work),
  not the usual-activity table's 10,270,447 usually employed.
*/

select
    'nso-nphc-2021'                              as dataset_id,
    'population_by_occupation'                   as indicator_id,
    pl.place_id,
    date '2021-11-25'                            as period_start,
    date '2021-11-25'                            as period_end,
    'instant'                                    as period_type,
    cast(a.persons as double)                    as value_numeric,
    cast(null as varchar)                        as value_text,
    'persons'                                    as unit_id,
    'actual'                                     as status,
    [
        struct_pack(dimension_id := 'occupation', member_id := a.member_id),
        struct_pack(dimension_id := 'sex', member_id := a.sex)
    ]                                            as dimensions
from {{ ref('stg_nso__census_occupation') }} a
inner join {{ ref('stg_nso__census_places') }} pl
    on pl.level = a.level
   and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
   and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
   and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
where a.level <> 'institutional'
