{{ config(materialized = 'view') }}

/*
  Census 2021 population by five-year age group and sex (Indv04), from NSO's
  longform tables.

  One row per area, age band and sex. The connector has already asserted the
  three reconciliations this table owes (male + female per row, bands to the
  all-ages row per area, local + institutional to the national total) and
  folded NSO's four oldest groups into '80+'. Band 'all' is the table's own
  all-ages row: staging keeps it so tests can reconcile against it, and
  int_observations drops it, because every total it could publish already
  comes from Indv01.

  Rows at level 'institutional' are each district's barracks, hostels, prisons
  and hospitals: they belong to no local unit and are never matched to a place.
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
    a.age_band,
    a.sex,
    cast(a.persons as integer)                           as persons
from {{ source('raw_nso_census', 'census_age_sex') }} a
left join {{ ref('nso_longform_district_names') }} f
    on f.longform_name = trim(a.district_name)
