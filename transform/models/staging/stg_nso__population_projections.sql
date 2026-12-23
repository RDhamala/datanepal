{{ config(materialized = 'view') }}

/*
  NSO's population projections, one row per place, scenario, year, sex and age
  band.

  The 2021 rows are left out. They are the report's starting population, the
  census count adjusted for its own purpose, and would stand beside the census
  as a second 2021 figure.

  Places take their census spelling here, from the two seeds of NSO's own variant
  names, so that they reach the census crosswalk.

  The report's 80-84 and 85+ are added into the 80+ the census tables use.
*/

with banded as (
    select
        p.level,
        coalesce(pn.census_name, trim(p.province))    as province_name,
        coalesce(dn.census_name, f.census_name, trim(p.district)) as district_name,
        p.scenario,
        cast(p.year as integer)                       as year,
        case
            when p.age_group = 'Total' then 'all'
            when p.age_group in ('80-84', '85+') then '80+'
            else cast(cast(split_part(p.age_group, '-', 1) as integer) as varchar)
                 || '-' || cast(cast(split_part(p.age_group, '-', 2) as integer) as varchar)
        end                                           as age_band,
        sum(p.population_total)                       as total,
        sum(p.population_male)                        as male,
        sum(p.population_female)                      as female
    from {{ source('raw_nso_projections', 'population_projections') }} p
    left join {{ ref('nso_longform_district_names') }} f
        on f.longform_name = trim(p.district)
    left join {{ ref('nso_projection_place_names') }} dn on dn.report_name = trim(p.district)
    left join {{ ref('nso_projection_place_names') }} pn on pn.report_name = trim(p.province)
    where p.year > 2021
    group by all
)

select
    b.level,
    nullif(b.province_name, '') as province_name,
    nullif(b.district_name, '') as district_name,
    b.scenario,
    b.year,
    b.age_band,
    s.sex,
    cast(s.persons as integer)  as persons
from banded b
cross join unnest([
    struct_pack(sex := 'all', persons := b.total),
    struct_pack(sex := 'male', persons := b.male),
    struct_pack(sex := 'female', persons := b.female)
]) as t(s)
