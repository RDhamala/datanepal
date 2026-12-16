{{ config(severity = 'error', error_if = '>0') }}

/*
  Every MoF fiscal-transfer row reaches the spine through
  mof_budget_code_crosswalk. A crosswalk that is not 1:1 and total drops or
  doubles a local government's grant without an error.

  Each check is against something independent of how the file was built:

  - 753 rows, and every current local unit of the spine has exactly one code;
  - a P-code that is not a current local unit;
  - the code's province digits disagree with the P-code's;
  - the code's own type digits disagree with the spine's place_type, which
    comes from the COD type digit, not from any name;
  - a province holds a different number of codes from the local units
    np_provinces expects there.
*/

with x as (select * from {{ ref('mof_budget_code_crosswalk') }}),
spine as (
    select source_pcode, place_type from {{ ref('int_places') }}
    where admin_level = 3 and not is_historical
),
typed as (
    select
        x.*,
        case
            when substr(budget_code, 6, 2) = '01' then 'metropolitan'
            when substr(budget_code, 6, 2) = '03' then 'sub_metropolitan'
            when substr(budget_code, 6, 1) = '1'  then 'municipality'
            when substr(budget_code, 6, 1) = '3'  then 'rural_municipality'
        end as code_type
    from x
)

select budget_code as key, 'not an eight-digit 801 code' as problem
from x where not regexp_full_match(budget_code, '801[0-9]{5}')

union all
select s.source_pcode, 'local unit has no MoF code'
from spine s left join x on x.ocha_pcode = s.source_pcode
where x.ocha_pcode is null

union all
select x.ocha_pcode, 'not a current local unit of the spine'
from x left join spine s on s.source_pcode = x.ocha_pcode
where s.source_pcode is null

union all
select budget_code, 'province digits disagree with the P-code'
from x where substr(budget_code, 4, 2) <> substr(ocha_pcode, 3, 2)

union all
select t.budget_code, 'code says ' || coalesce(t.code_type, 'no known type') || ', spine says ' || s.place_type
from typed t inner join spine s on s.source_pcode = t.ocha_pcode
where t.code_type is distinct from s.place_type

union all
select cast(p.province_id as varchar), 'expected ' || p.expected_palikas || ' codes, found ' || count(x.budget_code)
from {{ ref('np_provinces') }} p
left join x on cast(substr(x.budget_code, 4, 2) as integer) = p.province_id
group by p.province_id, p.expected_palikas
having count(x.budget_code) <> p.expected_palikas

union all
select 'total', 'expected 753 rows, found ' || count(*)
from x having count(*) <> 753
