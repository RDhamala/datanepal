{{ config(materialized = 'view') }}

/*
  Census 2021 households by household size (Indv02), from NSO's longform
  tables. One row per area and member, the row total as member 'all'.

  Unlike the other household tables this one counts institutions as
  households, so it carries one row per district at level 'institutional'.
  Those rows stay here so assert_household_size_reconciles can prove each
  district equals its local units plus its institutions; int_observations
  drops them, because an institution is not a household a reader would
  recognise and belongs to no local unit. District spellings reconciled as in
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
    a.member_id,
    cast(a.households as integer)                        as households
from {{ source('raw_nso_census', 'census_household_size') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
