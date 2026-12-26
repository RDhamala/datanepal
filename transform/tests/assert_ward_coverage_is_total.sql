{{ config(severity = 'error', error_if = '>0') }}

/*
  All 6,743 wards, under every figure, in every one of the 753 local units.

  Counted against numbers known from outside the load: 6,743 wards nationally
  and each province's share of them. The crosswalk in int_wards is an inner
  join, so a unit that stopped resolving would take its wards out of the
  platform without an error; this is where that shows.

  Within a unit the wards must be numbered 1 to N, since a missing or repeated
  number means a ward attached to the wrong unit even when the total is right.
*/

with wards as (select * from {{ ref('int_wards') }}),

provinces(province_code, expected) as (
    values ('NP01', 1157), ('NP02', 1271), ('NP03', 1121), ('NP04', 759),
           ('NP05', 983), ('NP06', 718), ('NP07', 734)
)

select 'province ' || e.province_code as key,
       count(w.place_id) || ' wards, expected ' || e.expected as problem
from provinces e
left join wards w on substr(w.parent_pcode, 1, 4) = e.province_code
group by e.province_code, e.expected
having count(w.place_id) <> e.expected

union all
select 'local units', count(distinct parent_place_id) || ' have wards, expected 753'
from wards
having count(distinct parent_place_id) <> 753

union all
select parent_pcode, 'wards are not numbered 1 to ' || count(*)
from wards
group by parent_pcode
having min(ward_no) <> 1 or max(ward_no) <> count(*) or count(distinct ward_no) <> count(*)

union all
select indicator_id || ' ' || dimension_key, count(distinct place_id) || ' wards, expected 6743'
from {{ ref('int_ward_observations') }}
group by indicator_id, dimension_key
having count(distinct place_id) <> 6743 or count(*) <> 6743
