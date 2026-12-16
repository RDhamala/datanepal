{{ config(materialized = 'view') }}

/*
  Census 2021 population absent abroad, by sex, from NSO's longform table
  Hhld18. All ages only. District spellings reconciled as in
  stg_nso__census_household_amenities.
*/

select
    a.row_id,
    a.level,
    trim(a.province_name)                                as province_name,
    coalesce(f.census_name, trim(a.district_name))       as district_name,
    case
        when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
        else trim(a.base_name)
    end                                                  as base_name,
    a.unit_type,
    a.sex,
    cast(a.absent_abroad as integer)                     as absent_abroad
from {{ source('raw_nso_census', 'census_absent_population') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
