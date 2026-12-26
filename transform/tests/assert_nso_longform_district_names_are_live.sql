{{ config(severity = 'error', error_if = '>0') }}

/*
  Every longform district alias still matches a district NSO publishes. If NSO
  aligns its two spellings, the seed row stops matching and quietly becomes a
  false statement about the source; this says so instead.
*/

select f.longform_name, 'alias no longer matches any longform district' as failure
from {{ ref('nso_longform_district_names') }} f
left join (
    select distinct district_name
    from {{ source('raw_nso_census', 'census_household_amenities') }}
) a on trim(a.district_name) = f.longform_name
where a.district_name is null
