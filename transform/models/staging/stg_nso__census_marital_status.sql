{{ config(materialized = 'view') }}

/*
  Census 2021 people aged 10 and over by marital status (Indv10).

  One row per area, sex and status, the total carried as member 'all'. Only
  NSO's all-ages row is taken; the five-year age groups stay in the source.
  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_marital_status_reconciles can prove each district
  equals its local units plus its institutions.
*/

with people as (
    select
        a.level,
        trim(a.province_name)                                as province_name,
        coalesce(f.census_name, trim(a.district_name))       as district_name,
        case
            when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
            else trim(a.base_name)
        end                                                  as base_name,
        a.unit_type,
        a.sex,
        a.persons, a.never_married, a.married, a.widowed, a.divorced, a.separated
    from {{ source('raw_nso_civil_status', 'census_marital_status') }} a
    left join {{ ref('nso_longform_district_names') }} f
        on f.longform_name = trim(a.district_name)
    where a.age_band = 'all'
)

select
    p.level, p.province_name, p.district_name, p.base_name, p.unit_type, p.sex,
    m.member_id,
    cast(m.persons as integer) as persons
from people p
cross join unnest([
    struct_pack(member_id := 'all', persons := p.persons),
    struct_pack(member_id := 'never_married', persons := p.never_married),
    struct_pack(member_id := 'married', persons := p.married),
    struct_pack(member_id := 'widowed', persons := p.widowed),
    struct_pack(member_id := 'divorced', persons := p.divorced),
    struct_pack(member_id := 'separated', persons := p.separated)
]) as t(m)
