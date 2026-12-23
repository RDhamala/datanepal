{{ config(materialized = 'view') }}

/*
  Census 2021 private households by whether a female member owns the house,
  land, both or neither, from NSO's longform table Hhld11. One row per area and
  member, the table's total carried as member 'all'.
*/

select
    a.row_id,
    a.table_id,
    a.level,
    trim(a.province_name)                                as province_name,
    coalesce(f.census_name, trim(a.district_name))       as district_name,
    case
        when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
        else trim(a.base_name)
    end                                                  as base_name,
    a.unit_type,
    a.member_id,
    cast(a.households as integer)  as households
from {{ source('raw_nso_work', 'census_female_property') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
