{{ config(materialized = 'view') }}

/*
  Census 2021 population by mother tongue and by caste/ethnicity, from NSO's
  two workbooks.

  One row per topic, area, group and sex, the area total carried as group 'all'.
  NSO lists a group in an area only where it has at least ten people there and
  counts the rest in 'Others', so an absent group is not a zero. The connector
  asserts that rule along with every total.

  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_population_groups_reconcile can prove each district
  equals its local units plus its institutions.
*/

select
    a.row_id,
    a.topic                                              as dimension_id,
    a.level,
    trim(a.province_name)                                as province_name,
    coalesce(f.census_name, trim(a.district_name))       as district_name,
    case
        when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
        else trim(a.base_name)
    end                                                  as base_name,
    a.unit_type,
    trim(a.group_name)                                   as group_name,
    a.sex,
    cast(a.persons as integer)                           as persons
from {{ source('raw_nso_population_groups', 'census_population_groups') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
