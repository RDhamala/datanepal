{{ config(materialized = 'view') }}

/*
  Census 2021 population by disability (Indv16), educational attainment
  (Indv18) and usual economic activity (Indv53), from NSO's longform tables.

  One row per area, table, sex and member, the row total carried as member
  'all'. The connector has asserted that categories sum to totals and that
  every level is complete. Rows at level 'institutional' are each district's
  barracks, hostels, prisons and hospitals: they belong to no local unit, are
  never matched to a place, and are kept only so
  assert_person_characteristics_reconcile can prove each district equals its
  local units plus its institutions.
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
from {{ source('raw_nso_census', 'census_person_characteristics') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
