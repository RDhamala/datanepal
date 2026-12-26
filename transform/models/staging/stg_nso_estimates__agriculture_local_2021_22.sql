/*
  The technical report's M1 and M2, one row per local government. Each name is
  split into a base name and the unit type its own suffix states, which the
  place match (int_nsca_places) requires to agree with the spine. The report
  misspells some suffixes ("Metropolitian", "Municipaity", "Gaunpaika"); they
  are read as written, and a name whose suffix states no type is left with a
  null type, which the totality test reports.
*/

with typed as (
    select
        pcode as ocha_pcode,
        serial as source_serial,
        district,
        area,
        farm_population,
        people_se,
        people_low,
        people_high,
        people_rse,
        area_ha,
        area_se,
        area_low,
        area_high,
        area_rse,
        regexp_extract(
            area,
            '(?i) (sub- ?metropolitian city|metropolitian city|metropolitan city|rural municipality|gaun ?pa?l?ika|urban municipality|municipa?l?i?ty)$',
            1
        ) as suffix
    from {{ source('raw_nso_estimates', 'agriculture_local_2021_22') }}
)

select
    * exclude (suffix),
    case
        when suffix = '' then null
        when regexp_matches(suffix, '(?i)^sub-') then 'sub_metropolitan'
        when regexp_matches(suffix, '(?i)metropolit') then 'metropolitan'
        when regexp_matches(suffix, '(?i)^(rural|gaun)') then 'rural_municipality'
        else 'municipality'
    end as unit_type,
    trim(left(area, length(area) - length(suffix))) as base_name
from typed
