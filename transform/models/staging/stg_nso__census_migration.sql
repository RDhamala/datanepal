{{ config(materialized = 'view') }}

/*
  Census 2021 birthplace (Indv22), last home (Indv25), and people who moved
  within Nepal by province of origin (Indv27), years since the move (Indv28)
  and reason (Indv29), from NSO's longform tables.

  One row per area, table, sex and member, the total carried as member 'all'.
  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_migration_reconciles can prove each district equals
  its local units plus its institutions.
*/

select
    a.row_id,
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
from {{ source('raw_nso_migration', 'census_migration') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
