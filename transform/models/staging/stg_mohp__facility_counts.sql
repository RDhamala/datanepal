{{ config(materialized = 'view') }}

/*
  The health facility registry's counts by local government, level and
  authority, one set per dated reading. A facility the registry lists with no
  level is kept, as '(blank)', so the totals are the registry's own.
*/

select
    row_id,
    cast(recorded_on as date)                         as recorded_on,
    trim(nhfr_code)                                   as nhfr_code,
    trim(registry_district)                           as registry_district,
    trim(registry_name)                               as registry_name,
    coalesce(nullif(trim(facility_level), ''), '(blank)') as facility_level,
    case trim(authority)
        when 'Government' then 'government'
        when 'Non-Government' then 'non_government'
    end                                               as operator,
    cast(facilities as integer)                       as facilities
from {{ source('raw_mohp_facilities', 'facility_counts') }}
