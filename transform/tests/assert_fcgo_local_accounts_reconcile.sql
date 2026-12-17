{{ config(severity = 'error', error_if = '>0') }}

/*
  Local governments' own expenditure (FCGO schedule 4.1), checked against
  things the observations do not produce themselves.

  - 753 schedule rows per year, and the crosswalk maps each (year, serial)
    exactly once to a distinct code, so no row is dropped or doubled by
    the joins in int_observations;
  - every `amount` row of the crosswalk still holds: the row's grants
    received from the federal government equal the federal ledger's release
    to that code within a rupee. A re-issued statement with its rows in a
    different order fails here, instead of moving spending between places;
  - observations exist at every level, one per year: 753 local
    governments, 77 districts, 7 provinces, the nation;
  - the national figure equals the schedule's column sum, and that sum the
    total FCGO prints under the schedule (Rs 4.37398E11 for 2081/82,
    printed to six figures);
  - every observation is status 'actual';
  - every `carried` row holds the code of the same serial in 2081/82, and
    the schedule's balances chain from year to year at the same serial:
    each opening balance equals the previous year's closing balance within
    a rupee. This is what makes carrying the order safe -- a statement
    printed in another order breaks the chain on every row after the
    change. Two gaps are printed in the statements themselves and are named
    here: Sonama (serial 205) opens 2081/82 Rs 1,000 above its 2080/81
    close, Naugad (710) Rs 10 above.

  The gap between grants received and grants released on reviewed rows is
  NOT asserted: in Bajhang and Darchula every unit received a little less
  than the ledger released, and in Siraha three units differ by 10-26%.
  It is a difference between two schedules of one statement, recorded in
  each reviewed row's note.
*/

with s as (select * from {{ ref('stg_fcgo__local_accounts') }}),
x as (select * from {{ ref('fcgo_local_account_crosswalk') }}),
r as (select * from {{ ref('stg_fcgo__local_releases') }}),
obs as (
    select o.*, fy.fiscal_year,
        case when p.place_type in ('metropolitan', 'sub_metropolitan', 'municipality', 'rural_municipality')
             then 'local' else p.place_type end as level
    from {{ ref('int_observations') }} o
    inner join {{ ref('int_places') }} p using (place_id)
    inner join {{ ref('np_fiscal_years') }} fy
        on fy.period_start = o.period_start and fy.period_end = o.period_end
    where o.indicator_id = 'local_government_expenditure'
),
expected_counts(level, places) as (
    values ('local', 753), ('district', 77), ('province', 7), ('country', 1)
),
counts as (select fiscal_year, level, count(*) as n from obs group by 1, 2),
printed(fiscal_year, total_expenditure) as (
    values ('2079/80', 453817729787.82), ('2080/81', 423790272385.53), ('2081/82', 4.37398e11)
),
-- (fiscal year of the opening balance, serial, opening minus previous close)
printed_gaps(fiscal_year, serial, gap) as (
    values ('2081/82', 205, 1000.00), ('2081/82', 710, 10.00)
),
chain as (
    select nxt.fiscal_year, nxt.serial, nxt.opening_balance - prv.closing_balance as gap
    from s nxt
    inner join {{ ref('np_fiscal_years') }} fn on fn.fiscal_year = nxt.fiscal_year
    inner join {{ ref('np_fiscal_years') }} fp on fp.period_end + interval 1 day = fn.period_start
    inner join s prv on prv.fiscal_year = fp.fiscal_year and prv.serial = nxt.serial
)

select s.fiscal_year || ' ' || count(*) as key, 'schedule rows per year, expected 753' as problem
from s group by s.fiscal_year having count(*) <> 753

union all
select s.fiscal_year || ' row ' || s.serial, 'schedule row has no crosswalk row'
from s left join x on x.fiscal_year = s.fiscal_year and x.serial = s.serial
where x.serial is null

union all
select x.fiscal_year || ' row ' || x.serial, 'crosswalk row for a serial the schedule does not carry'
from x left join s on s.fiscal_year = x.fiscal_year and s.serial = x.serial
where s.serial is null and x.fiscal_year in (select fiscal_year from s)

union all
select fiscal_year || ' row ' || serial, 'serial mapped more than once'
from x group by fiscal_year, serial having count(*) > 1

union all
select fiscal_year || ' ' || budget_code, 'code mapped from more than one row'
from x group by fiscal_year, budget_code having count(*) > 1

union all
select x.fiscal_year || ' row ' || x.serial,
       'amount row no longer matches: grants received ' || s.federal_grants
       || ', released to ' || x.budget_code || ' ' || coalesce(cast(r.released as varchar), 'nothing')
from x
inner join s on s.fiscal_year = x.fiscal_year and s.serial = x.serial
left join r on r.fiscal_year = x.fiscal_year and r.budget_code = x.budget_code
where x.method = 'amount' and (r.released is null or abs(r.released - s.federal_grants) >= 1)

union all
select y.fiscal_year || ' ' || e.level || ' ' || coalesce(c.n, 0), 'observations at this level, expected ' || e.places
from (select distinct fiscal_year from s) y
cross join expected_counts e
left join counts c on c.fiscal_year = y.fiscal_year and c.level = e.level
where coalesce(c.n, 0) <> e.places

union all
select o.fiscal_year || ' ' || o.value_numeric, 'national expenditure differs from the schedule sum ' || t.total
from obs o
inner join (select fiscal_year, sum(total_expenditure) as total from s group by 1) t using (fiscal_year)
where o.level = 'country' and abs(o.value_numeric - t.total) > 1

union all
select t.fiscal_year || ' ' || t.total, 'schedule sum differs from the printed total ' || p.total_expenditure
from (select fiscal_year, sum(total_expenditure) as total from s group by 1) t
inner join printed p using (fiscal_year)
where abs(t.total - p.total_expenditure) > p.total_expenditure * 1e-5

union all
select o.fiscal_year || ' ' || o.place_id, 'expenditure not labelled actual'
from obs o where o.status <> 'actual'

union all
select x.fiscal_year || ' row ' || x.serial,
       'carried row maps to ' || x.budget_code || ', 2081/82 serial maps to ' || coalesce(a.budget_code, 'nothing')
from x
left join x a on a.fiscal_year = '2081/82' and a.serial = x.serial
where x.method = 'carried' and (a.budget_code is null or a.budget_code <> x.budget_code)

union all
select c.fiscal_year || ' row ' || c.serial,
       'opening balance differs from the previous closing by ' || round(c.gap, 2)
from chain c
left join printed_gaps g using (fiscal_year, serial)
where abs(c.gap - coalesce(g.gap, 0)) >= 1

union all
select g.fiscal_year || ' row ' || g.serial, 'a named balance gap is no longer in the statements'
from printed_gaps g
left join chain c using (fiscal_year, serial)
where c.serial is null or abs(c.gap - g.gap) >= 1
