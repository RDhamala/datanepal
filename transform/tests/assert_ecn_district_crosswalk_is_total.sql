{{ config(severity = 'error', error_if = '>0') }}

/*
  ECN numbers districts in its own order -- its 5 is Sankhuwasabha, where
  NP0105 is Morang -- so every constituency reaches the spine through
  ecn_district_crosswalk. A crosswalk that is not 1:1 and total drops or
  doubles seats without an error, which is the partial load this platform
  fears most.

  Four ways it can be wrong, each checked against something independent of
  the crosswalk itself:

  - an ECN district that ECN publishes has no row, or a row has no district;
  - two ECN ids map to one P-code, or one id to two;
  - a P-code that is not a current district of the spine;
  - the P-code's province digits disagree with the province ECN itself
    files the district under. The crosswalk was built spatially, so this is
    the check that a polygon test did not land in a neighbour.
*/

with x as (select * from {{ ref('ecn_district_crosswalk') }}),
ecn as (select * from {{ ref('stg_ecn__districts') }}),
spine as (
    select source_pcode from {{ ref('int_places') }}
    where place_type = 'district' and not is_historical
)

select cast(ecn.ecn_district_id as varchar) as key, 'ECN district has no crosswalk row' as problem
from ecn left join x using (ecn_district_id)
where x.ecn_district_id is null

union all
select cast(x.ecn_district_id as varchar), 'crosswalk row for a district ECN does not publish'
from x left join ecn using (ecn_district_id)
where ecn.ecn_district_id is null

union all
select ocha_pcode, 'P-code mapped from more than one ECN district'
from x group by ocha_pcode having count(*) > 1

union all
select cast(ecn_district_id as varchar), 'ECN district mapped more than once'
from x group by ecn_district_id having count(*) > 1

union all
select x.ocha_pcode, 'not a current district of the spine'
from x left join spine s on s.source_pcode = x.ocha_pcode
where s.source_pcode is null

union all
select cast(x.ecn_district_id as varchar), 'province disagrees with ECN''s own filing'
from x inner join ecn using (ecn_district_id)
where cast(substr(x.ocha_pcode, 3, 2) as integer) <> ecn.province_id

union all
select 'total', 'expected 77 rows, found ' || count(*)
from x having count(*) <> 77
