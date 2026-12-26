{{ config(materialized = 'view') }}

/*
  Census 2021 population absent abroad by destination region (Hhld19) and
  reason of absence (Hhld20), by sex, from NSO's longform tables. All ages
  only, one row per area, table, sex and member, the row total as member
  'all'. The connector has asserted each row's categories sum to its total
  and the national total matches Hhld18's 2,190,592 -- the two files count
  the same people. District spellings reconciled as in
  stg_nso__census_household_amenities.
*/

select
    a.row_id,
    a.table_id,
    a.dimension_id,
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
from {{ source('raw_nso_census', 'census_absent_characteristics') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
