{{ config(materialized = 'view') }}

/*
  Census 2021 children aged 0 to 5 by birth registration (Indv71).

  One row per area, sex and status, the total carried as member 'all'.
  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_birth_registration_reconciles can prove each district
  equals its local units plus its institutions.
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
    cast(a.persons as integer)                           as persons,
    cast(a.aged_0_to_4 as integer)                       as aged_0_to_4,
    cast(a.aged_5 as integer)                            as aged_5
from {{ source('raw_nso_civil_status', 'census_birth_registration') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
