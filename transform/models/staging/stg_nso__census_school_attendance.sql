{{ config(materialized = 'view') }}

/*
  Census 2021 children aged 5 to 14 by school attendance (Indv20).

  One row per area, sex and status, the total carried as member 'all' and both
  sexes as sex 'all'. The source runs to age 25, but from 15 it leaves out
  everyone who has passed the SLC/SEE, so only the ages marked whole_cohort are
  taken. See ingestion/sources/nso_school_attendance.py.

  Institutional rows belong to no local unit and are never matched to a place.
  They are kept so assert_school_attendance_reconciles can prove each district
  equals its local units plus its institutions.
*/

with children as (
    select
        a.level,
        trim(a.province_name)                            as province_name,
        coalesce(f.census_name, trim(a.district_name))   as district_name,
        case
            when a.level = 'district' then coalesce(f.census_name, trim(a.base_name))
            else trim(a.base_name)
        end                                              as base_name,
        a.unit_type,
        coalesce(a.sex, 'all')                           as sex,
        sum(a.persons)                                   as persons,
        sum(a.attending)                                 as attending,
        sum(a.attended_before)                           as attended_before,
        sum(a.never_attended)                            as never_attended,
        sum(a.not_stated)                                as not_stated
    from {{ source('raw_nso_school_attendance', 'census_school_attendance') }} a
    left join {{ ref('nso_longform_district_names') }} f
        on f.longform_name = trim(a.district_name)
    where a.whole_cohort
    group by grouping sets ((1, 2, 3, 4, 5, a.sex), (1, 2, 3, 4, 5))
)

select
    c.level,
    c.province_name,
    c.district_name,
    c.base_name,
    c.unit_type,
    c.sex,
    m.member_id,
    cast(m.persons as integer) as persons
from children c
cross join unnest([
    struct_pack(member_id := 'all', persons := c.persons),
    struct_pack(member_id := 'attending', persons := c.attending),
    struct_pack(member_id := 'attended_before', persons := c.attended_before),
    struct_pack(member_id := 'never_attended', persons := c.never_attended),
    struct_pack(member_id := 'not_stated', persons := c.not_stated)
]) as t(m)
