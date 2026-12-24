{{ config(severity = 'error', error_if = '>0') }}

/*
  Every census area must resolve to a place. No exceptions, no silent drops.

  The census carries no P-codes, so this join runs on name and type. That makes
  it the most fragile join in the project and the one most worth guarding: a
  place that fails to resolve does not error, it just vanishes, and a local
  government page renders "no data" rather than "we failed to load this".

  It also guards the crosswalk in nso_name_fixes from the other direction. If
  NSO corrects "Melanchi" to "Melamchi" in a future release, that crosswalk row
  stops matching anything -- and because the direct match then succeeds, nothing
  breaks. But if NSO renames a unit we have no fix for, this fails, which is
  what we want.

  The key is the one int_observations joins on: level, district, base name
  and unit type. It used to stop at the name, so a table whose suffix read
  "Gaunpalika" where the population table read "Municipality" for the same
  district and name passed here -- the name resolved -- and then matched no
  crosswalk row in the type-keyed observation join, which is an inner join.
  Its figures for that unit would have vanished with this test green.
*/

with areas as (
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_population') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_literacy') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_household_amenities') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_absent_population') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_person_characteristics') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_religion') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_population_groups') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_workers') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_school_attendance') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_female_property') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_housing_quality') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_household_size') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_household_facilities') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_absent_characteristics') }}
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_marital_status') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_birth_registration') }}
    where level <> 'institutional'
    union
    select distinct level, district_name, base_name, unit_type
    from {{ ref('stg_nso__census_occupation') }}
    where level <> 'institutional'
)

select
    a.level,
    a.district_name,
    a.base_name,
    a.unit_type,
    'census area did not resolve to a canonical place' as problem
from areas a
left join {{ ref('stg_nso__census_places') }} p
    on p.level = a.level
   and coalesce(p.district_name, '~') = coalesce(a.district_name, '~')
   and coalesce(p.base_name, '~') = coalesce(a.base_name, '~')
   and coalesce(p.unit_type, '~') = coalesce(a.unit_type, '~')
where p.place_id is null
