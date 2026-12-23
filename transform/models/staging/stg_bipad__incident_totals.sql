/*
  BIPAD incident totals by ward, year and hazard.

  is_default_ward marks the 75 wards that hold every record before 2017, one
  for each district of the time. Those incidents were known to the district and
  no further, and the ward is only where the portal put them.
*/
with default_wards as (
    select distinct ward_id
    from {{ source('raw_bipad_incidents', 'incident_totals') }}
    where year < 2017
),

loads as (
    -- Nepal's calendar year on the day the records were read.
    select year(max(inserted_at) at time zone 'Asia/Kathmandu') as year_read
    from {{ source('raw_bipad_incidents', '_dlt_loads') }}
    where status = 0
)

select
    t.row_id,
    t.municipality_id,
    m.district_id,
    m.type                              as area_type,
    t.ward_id,
    t.ward_id is not null
        and t.ward_id in (select ward_id from default_wards) as is_default_ward,
    t.year,
    t.year < l.year_read                as is_complete_year,
    h.name_en                           as hazard,
    t.incidents,
    t.deaths,
    t.missing,
    t.injured,
    t.houses_destroyed,
    t.houses_damaged,
    t.families_affected
from {{ source('raw_bipad_incidents', 'incident_totals') }} t
left join {{ source('raw_bipad_incidents', 'municipalities') }} m using (municipality_id)
left join {{ source('raw_bipad_incidents', 'hazards') }} h using (hazard_id)
cross join loads l
