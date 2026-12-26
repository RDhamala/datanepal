{{ config(materialized = 'view') }}

/*
  Census 2021 households owning each amenity or asset (Hhld10), from NSO's
  longform tables. One row per area and member, the row total as member 'all'.

  Multi-response: a household owning a radio and a television appears under
  both, so the facility members do not sum to 'all' and nothing downstream may
  treat this as a partition. The identity the connector asserts instead is
  'none' + 'at_least_one' = 'all' on every row. District spellings reconciled
  as in stg_nso__census_household_amenities.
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
    a.member_id,
    cast(a.households as integer)                        as households
from {{ source('raw_nso_census', 'census_household_facilities') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
