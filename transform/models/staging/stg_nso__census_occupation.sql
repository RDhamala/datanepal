{{ config(materialized = 'view') }}

/*
  Census 2021 people who worked in the year before the census, by occupation
  (Indv55). The same people as industry and employment status (Indv56, Indv60).

  One row per area, sex and occupation, the total carried as member 'all'.
  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_occupation_reconciles can prove each district equals
  its local units plus its institutions.
*/

select
    a.level,
    trim(a.province_name)                                as province_name,
    coalesce(f.census_name, trim(a.district_name))       as district_name,
    case
        when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
        else trim(a.base_name)
    end                                                  as base_name,
    a.unit_type,
    a.sex,
    a.member_id,
    cast(a.persons as integer)                           as persons
from {{ source('raw_nso_occupation', 'census_occupation') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
