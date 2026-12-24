{{ config(severity = 'error', error_if = '>0') }}

/*
  np_fiscal_months comes from a calendar table, not a government notice
  (ADR-0023). It is trusted only as far as this checks it:

  - every cited fiscal year has twelve months, the first starting on the
    year's cited Shrawan 1 and the last ending on its cited last day of
    Ashadh -- 16 dates no rule gets right, since Shrawan 1 falls on 16 or 17
    July;
  - months are contiguous across the whole table, and 29 to 32 days long;
  - beyond the newest cited year there is at most one more year: the current
    one, whose months NRB is already reporting;
  - every month NRB reports ends in the Gregorian month NRB labels it with
    ("mid-November" is the end of Kartik). That ties the table to the
    publisher's own reading of the calendar, month by month.
*/

with fm as (select * from {{ ref('np_fiscal_months') }}),
fy as (select * from {{ ref('np_fiscal_years') }}),
ordered as (
    select *, lead(period_start) over (order by period_start) as next_start from fm
),
per_year as (
    select fiscal_year, count(*) as n, min(period_start) as first_day, max(period_end) as last_day,
           min(month_number) as lo, max(month_number) as hi
    from fm group by 1
)

select fy.fiscal_year as key, 'cited year has ' || coalesce(p.n, 0) || ' months' as problem
from fy left join per_year p using (fiscal_year)
where coalesce(p.n, 0) <> 12 or p.lo <> 1 or p.hi <> 12

union all
select fy.fiscal_year, 'calendar runs ' || p.first_day || ' to ' || p.last_day
       || ', the cited notice ' || fy.period_start || ' to ' || fy.period_end
from fy inner join per_year p using (fiscal_year)
where p.first_day <> fy.period_start or p.last_day <> fy.period_end

union all
select fiscal_year || ' ' || month_number, 'next month does not start the day after this one ends'
from ordered
where next_start is not null and next_start <> period_end + interval 1 day

union all
select fiscal_year || ' ' || month_number, 'month is ' || (period_end - period_start + 1) || ' days'
from fm
where period_end - period_start + 1 not between 29 and 32

union all
select 'beyond cited', count(distinct fiscal_year) || ' uncited years, expected at most 1'
from fm where fiscal_year not in (select fiscal_year from fy)
having count(distinct fiscal_year) > 1

union all
select distinct s.fiscal_year || ' ' || s.month_number,
       'NRB labels it ' || s.mid_month || ' but it ends ' || fm.period_end
from {{ ref('stg_nrb__cmefs') }} s
inner join fm on fm.fiscal_year = s.fiscal_year and fm.month_number = s.month_number
where s.month_number is not null and monthname(fm.period_end) <> s.mid_month
