/*
  The registry's 753 local government codes reach the spine one to one.

  Independent of how the seed was built: the registry's first digit is the
  province, which must agree with the P-code's, and the unit type in the
  registry's own name must agree with the spine's place_type.
*/

with x as (select * from {{ ref('nhfr_local_unit_crosswalk') }}),
spine as (
    select source_pcode, place_type from {{ ref('int_places') }}
    where admin_level = 3 and not is_historical
),
typed as (
    select x.*, case
        when lower(registry_name) similar to '.*sub-?\s?metropolitan.*' then 'sub_metropolitan'
        when lower(registry_name) like '%metropolitan%' then 'metropolitan'
        when lower(registry_name) like '%rural municipality' then 'rural_municipality'
        -- The registry misspells one: "Bhirkot Municipaity".
        when lower(registry_name) similar to '.*municipal?ity' then 'municipality'
    end as registry_type
    from x
)

select s.source_pcode as key, 'local government has no registry code' as problem
from spine s left join x on x.ocha_pcode = s.source_pcode
where x.nhfr_code is null

union all
select x.nhfr_code, 'not a current local government'
from x left join spine s on s.source_pcode = x.ocha_pcode
where s.source_pcode is null

union all
select nhfr_code, 'province disagrees with the P-code'
from x where substr(nhfr_code, 1, 1) <> substr(ocha_pcode, 4, 1)

union all
select t.nhfr_code, 'registry says ' || coalesce(t.registry_type, 'no known type')
    || ', spine says ' || s.place_type
from typed t inner join spine s on s.source_pcode = t.ocha_pcode
where t.registry_type is distinct from s.place_type

union all
select distinct c.nhfr_code, 'registry code or name is not in the crosswalk'
from {{ ref('stg_mohp__facility_counts') }} c
left join x on x.nhfr_code = c.nhfr_code and x.registry_name = c.registry_name
where x.nhfr_code is null
