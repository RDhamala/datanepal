{{ config(severity = 'error', error_if = '>0') }}

/*
  A fiscal year's dates come from np_fiscal_years, never from a rule
  (ADR-0011). Shrawan 1 falls on 16 or 17 July, so a "starts 16 July"
  shortcut would be wrong in some years and raise no error.

  - every fiscal_year observation's dates match a cited row exactly;
  - consecutive rows are contiguous, each starting the day after the last
    ends, so no day belongs to two fiscal years or to none;
  - each row starts and ends in July, and its label agrees with its start:
    the year starting in July of AD Y is BS Y+57/Y+58. The web derives the
    label from period_start by this rule, and this is what keeps the two from
    drifting apart.
*/

with fy as (select * from {{ ref('np_fiscal_years') }}),
obs as (
    select distinct dataset_id, period_start, period_end
    from {{ ref('int_observations') }}
    where period_type = 'fiscal_year'
),
ordered as (
    select *, lead(period_start) over (order by period_start) as next_start
    from fy
)

select o.dataset_id || ' ' || o.period_start as key, 'fiscal-year period matches no cited row' as problem
from obs o
left join fy on fy.period_start = o.period_start and fy.period_end = o.period_end
where fy.fiscal_year is null

union all
select fiscal_year, 'next fiscal year does not start the day after this one ends'
from ordered
where next_start is not null and next_start <> period_end + interval 1 day

union all
select fiscal_year, 'does not start and end in July'
from fy
where month(period_start) <> 7 or month(period_end) <> 7 or period_end <= period_start

union all
select fiscal_year, 'label disagrees with its start date'
from fy
where fiscal_year <> cast(year(period_start) + 57 as varchar) || '/'
                     || lpad(cast((year(period_start) + 58) % 100 as varchar), 2, '0')
