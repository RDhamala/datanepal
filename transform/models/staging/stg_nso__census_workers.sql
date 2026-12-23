{{ config(materialized = 'view') }}

/*
  Census 2021 people who worked in the year before the census, by industry
  (Indv56) and employment status (Indv60), from NSO's longform tables.

  One row per area, table, sex and member, the total carried as member 'all'.
  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_workers_reconcile can prove each district equals its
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
    cast(a.persons as integer)  as persons
from {{ source('raw_nso_work', 'census_workers') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
