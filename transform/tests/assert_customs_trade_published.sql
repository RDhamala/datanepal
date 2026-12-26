{{ config(severity = 'error', error_if = '>0') }}

/*
  Customs' trade by partner and by HS chapter reaches the published table
  whole, and adds up to what Customs and NRB say the total is.

  - every partner Customs names has a row in customs_partner_crosswalk, and
    every HS chapter a dimension member, so nothing drops at the join;
  - every staged partner and chapter value whose month can be dated is
    published exactly once;
  - for every month, the published partners sum to Customs' own Table 1
    total, and so do the published chapters, to a rupee in a million;
  - two totals pinned from Customs' report itself, Table 1 of "Nepal Foreign
    Trade Statistics, Based on First Five Month (Shrawan-Mangsir) of FY
    2083/84": imports Rs 1,034,407,206.13 thousand and exports Rs
    163,717,697.80 thousand. The published partners must reach them to
    Rs 1,000. A unit or scaling slip moves these by orders of magnitude, and
    a lost partner by its trade;
  - where NRB's monthly tables (nrb-cmefs) publish the same months, its
    year-to-date imports and exports agree with the published partners to
    0.01%, and at least one month must be compared for each, so a change
    to NRB's indicator or period type cannot make the check pass empty.
    NRB prints Customs' preliminary totals for the year so far; if they
    ever differ, the page's "NRB leads" caveat needs rethinking;
  - the newest month is no older than NRB's newest year-to-date month
    (Customs publishes first), and ends no more than 75 days before the
    copy was retrieved (Customs posts within about three weeks of a month's
    end), so a refresh that silently kept a stale page fails.
*/

with staged as (
    select * from {{ ref('stg_customs__trade') }}
),
published as (
    select o.*, fm.fiscal_year, fm.month_number,
           list_filter(o.dimensions, d -> d.member_id <> 'all')[1].dimension_id as axis
    from {{ ref('int_observations') }} o
    left join {{ ref('np_fiscal_months') }} fm on fm.period_end = o.period_end
    where o.dataset_id = 'customs-foreign-trade'
),
dateable as (
    select flow, breakdown, count(*) as n
    from staged
    where breakdown in ('chapter', 'partner')
      and fiscal_year in (select fiscal_year from {{ ref('np_fiscal_months') }})
    group by 1, 2
),
counts as (
    select case indicator_id when 'customs_imports_npr' then 'imports' else 'exports' end as flow,
           case axis when 'partner_country' then 'partner' else 'chapter' end as breakdown,
           count(*) as n
    from published group by 1, 2
),
sums as (
    select indicator_id, axis, period_end, fiscal_year, month_number,
           sum(value_numeric) as total
    from published group by all
),
stated as (
    select fiscal_year, month_number,
           case flow when 'imports' then 'customs_imports_npr' else 'customs_exports_npr' end as indicator_id,
           value_thousand * 1000 as total
    from staged where breakdown = 'total'
),
pins as (
    select * from (values
        ('customs_imports_npr', date '2026-12-15', 1034407206.13158 * 1000),
        ('customs_exports_npr', date '2026-12-15', 163717697.79657 * 1000)
    ) as t(indicator_id, period_end, expected)
),
nrb as (
    select case indicator_id when 'merchandise_imports_npr' then 'customs_imports_npr'
                             else 'customs_exports_npr' end as indicator_id,
           period_end, value_numeric
    from {{ ref('int_observations') }}
    where dataset_id = 'nrb-cmefs' and period_type = 'fiscal_year_to_date'
      and indicator_id in ('merchandise_imports_npr', 'merchandise_exports_npr')
)

select 'partner ' || code as key, 'no row in customs_partner_crosswalk' as problem
from staged
where breakdown = 'partner'
  and code not in (select customs_name from {{ ref('customs_partner_crosswalk') }})
group by code

union all
select 'chapter ' || code, 'no hs_chapter member ch' || code
from staged
where breakdown = 'chapter'
  and 'ch' || code not in (
      select member_id from {{ ref('seed_dimension_members') }} where dimension_id = 'hs_chapter')
group by code

union all
select d.flow || ' ' || d.breakdown,
       'staged ' || d.n || ' dateable values, published ' || coalesce(c.n, 0)
from dateable d left join counts c using (flow, breakdown)
where d.n <> coalesce(c.n, 0)

union all
select s.indicator_id || ' ' || s.axis || ' ' || s.period_end,
       'parts sum to ' || s.total || ', Customs states ' || t.total
from sums s
inner join stated t using (indicator_id, fiscal_year, month_number)
where abs(s.total - t.total) > 1e-6 * t.total

union all
select p.indicator_id || ' ' || p.period_end,
       'expected ' || p.expected || ', partners sum to ' || coalesce(cast(s.total as varchar), 'nothing')
from pins p
left join sums s
    on s.indicator_id = p.indicator_id and s.period_end = p.period_end
   and s.axis = 'partner_country'
where s.total is null or abs(s.total - p.expected) > 1000

union all
select s.indicator_id || ' ' || s.period_end,
       'partners sum to ' || s.total || ', NRB publishes ' || n.value_numeric
from sums s
inner join nrb n using (indicator_id, period_end)
where s.axis = 'partner_country'
  and abs(s.total - n.value_numeric) > 1e-4 * abs(n.value_numeric)

union all
select i.indicator_id, 'no month compared with NRB; its indicator or period type may have changed'
from (values ('customs_imports_npr'), ('customs_exports_npr')) as i(indicator_id)
where not exists (
    select 1 from sums s inner join nrb n using (indicator_id, period_end)
    where s.indicator_id = i.indicator_id and s.axis = 'partner_country'
)

union all
select 'newest month',
       'newest is ' || coalesce(cast(max(p.period_end) as varchar), 'nothing')
       || ', older than NRB''s newest year-to-date month, ' || n.newest
from published p, (select max(period_end) as newest from nrb) n
group by n.newest
having max(p.period_end) is null or max(p.period_end) < n.newest

union all
select 'newest month',
       'newest is ' || coalesce(cast(max(p.period_end) as varchar), 'nothing')
       || ', more than 75 days before the copy was retrieved on ' || cast(r.retrieved as date)
from published p,
     (select max(inserted_at) as retrieved
      from {{ source('raw_customs_trade', '_dlt_loads') }}) r
group by r.retrieved
having max(p.period_end) is null
    or max(p.period_end) < cast(r.retrieved as date) - interval 75 day
