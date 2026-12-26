{{ config(severity = 'error', error_if = '>0') }}

/*
  Annex 2.7's provinces are columns, mapped to P-codes by position in
  fcgo_province_crosswalk, because the header names are garbled. This
  checks each column against a source that reaches places by code: what the
  province's own local governments say they received from their province
  government (schedule 4.1, through the MoF code crosswalk).

  COFOG group 01.8 is the province's transfers to local governments. In
  every province and year read, local governments report receiving 92% to
  100% of it (2079/80 to 2081/82; Bagmati lowest each year). So:

  - received / transferred lies between 0.85 and 1.05 for every column;
  - and, over the three years together, no other province's local
    governments come closer to that column's figures than its own -- which
    is what a swapped column breaks. Years are pooled because the mapping
    does not change between them, and in 2079/80 alone Koshi and Madhesh
    (Rs 3.55bn, 3.60bn) and Lumbini and Karnali are too close to tell
    apart.
*/

with grants as (
    select s.fiscal_year, left(m.ocha_pcode, 4) as pcode, sum(s.province_grants) as received
    from {{ ref('stg_fcgo__local_accounts') }} s
    inner join {{ ref('fcgo_local_account_crosswalk') }} x
        on x.fiscal_year = s.fiscal_year and x.serial = s.serial
    inner join {{ ref('mof_budget_code_crosswalk') }} m on m.budget_code = x.budget_code
    group by 1, 2
),
transfers as (
    select f.fiscal_year, c.ocha_pcode as pcode, cast(f.amount as double) as transferred
    from {{ ref('stg_fcgo__province_functions') }} f
    inner join {{ ref('fcgo_province_crosswalk') }} c using (province_column)
    where f.cofog_code = '01.8'
),
distance as (
    select t.pcode, g.pcode as candidate, sum(abs(g.received - t.transferred)) as gap
    from transfers t
    inner join grants g using (fiscal_year)
    group by 1, 2
),
nearest as (
    select pcode, arg_min(candidate, gap) as closest from distance group by 1
)

select t.fiscal_year || ' ' || t.pcode as key,
       'local governments received ' || coalesce(g.received, 0) || ' of '
       || t.transferred || ' transferred' as problem
from transfers t
left join grants g using (fiscal_year, pcode)
where g.received is null or g.received / t.transferred not between 0.85 and 1.05

union all
select pcode, 'column is closest to ' || closest || '''s local governments'
from nearest
where closest <> pcode

union all
select 'years', 'expected 3 fiscal years with transfers, found ' || count(distinct fiscal_year)
from transfers
having count(distinct fiscal_year) <> 3
