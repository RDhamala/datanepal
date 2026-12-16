{{ config(materialized = 'view') }}

/*
  Census 2021 households by drinking water source, cooking fuel, lighting
  source and toilet type, from NSO's longform tables Hhld06-09.

  One row per area, dimension and member, the table's row total carried as
  member 'all'. The connector has already asserted that each row's categories
  sum to its total and that every level is complete, so this model only types
  the columns and reconciles NSO's two spellings of the Nawalparasi districts
  (see nso_longform_district_names) so the rows reach the existing crosswalk.
*/

select
    a.row_id,
    a.table_id,
    a.dimension_id,
    a.level,
    trim(a.province_name)                                as province_name,
    coalesce(f.census_name, trim(a.district_name))       as district_name,
    -- A district's base name is its own name, so it is reconciled too.
    case
        when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
        else trim(a.base_name)
    end                                                  as base_name,
    a.unit_type,
    a.member_id,
    cast(a.households as integer)                        as households
from {{ source('raw_nso_census', 'census_household_amenities') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
