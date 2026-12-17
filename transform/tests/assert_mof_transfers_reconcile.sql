{{ config(severity = 'error', error_if = '>0') }}

/*
  MoF's federal grants to local governments, checked against things the
  observations do not produce themselves.

  The failure to fear is the quiet one: an inner join that drops a local
  government (a code missing from the crosswalk, a fiscal year missing from
  np_fiscal_years) under-reports its district, its province and the nation,
  and every figure still looks plausible. So:

  - every book row reaches an observation: 753 local governments per year,
    77 districts, 7 provinces, 1 nation, each with all seven figures;
  - the book's identities hold after typing;
  - at every place, the four grant types and current + capital each sum to
    the total;
  - the national total equals the book, so the roll-up neither drops nor
    double-counts;
  - and the national figures equal what was stated outside the book: the
    budget speech for 2082/83 (equalization Rs 88.97bn, conditional
    Rs 211.46bn, complementary Rs 10.06bn) and NNRFC's Rs 88bn equalization
    recommendation for 2081/82; and for 2079/80 and 2080/81, the grand
    total FCGO prints as the original budget in its statements for those
    years (Rs 300.3716bn and Rs 295.0202bn). See
    ingestion/sources/mof_transfers.py.
*/

with s as (select * from {{ ref('stg_mof__local_transfers') }}),
o as (
    select
        o.*,
        p.place_type,
        fy.fiscal_year,
        max(case when d.dimension_id = 'grant_type' then d.member_id end) over (partition by o.observation_id) as grant_type,
        max(case when d.dimension_id = 'expenditure_class' then d.member_id end) over (partition by o.observation_id) as expenditure_class
    from {{ ref('int_observations') }} o
    cross join unnest(o.dimensions) as t(d)
    inner join {{ ref('int_places') }} p using (place_id)
    inner join {{ ref('np_fiscal_years') }} fy
        on fy.period_start = o.period_start and fy.period_end = o.period_end
    where o.indicator_id = 'federal_transfers_to_local_governments'
      and o.dataset_id = 'mof-intergovernmental-transfers'  -- FCGO's actuals have their own test
),
obs as (select distinct observation_id, place_id, place_type, fiscal_year, grant_type, expenditure_class, value_numeric from o),
expected_counts(level, places) as (
    values ('local', 753), ('district', 77), ('province', 7), ('country', 1)
),
counts as (
    select
        fiscal_year,
        case when place_type in ('metropolitan', 'sub_metropolitan', 'municipality', 'rural_municipality')
             then 'local' else place_type end as level,
        count(*) as n
    from obs group by 1, 2
),
totals as (
    select
        place_id, fiscal_year,
        max(case when grant_type = 'all' and expenditure_class = 'all' then value_numeric end) as total,
        sum(case when grant_type <> 'all' then value_numeric end) as by_grant,
        sum(case when expenditure_class <> 'all' then value_numeric end) as by_class
    from obs group by 1, 2
),
national as (
    select
        fiscal_year,
        max(case when grant_type = 'all' and expenditure_class = 'all' then value_numeric end) as total,
        max(case when grant_type = 'equalization' then value_numeric end) as equalization,
        max(case when grant_type = 'conditional' then value_numeric end) as conditional,
        max(case when grant_type = 'complementary' then value_numeric end) as complementary
    from obs where place_type = 'country' group by 1
),
stated(fiscal_year, figure, lo, hi) as (
    values
        ('2082/83', 'equalization',  88965000000, 88975000000),
        ('2082/83', 'conditional',  211455000000, 211465000000),
        ('2082/83', 'complementary', 10055000000, 10065000000),
        ('2081/82', 'equalization',  87500000000, 88500000000),
        ('2080/81', 'total',        295020200000, 295020200000),
        ('2079/80', 'total',        300371600000, 300371600000)
)

select s.fiscal_year || ' ' || count(*) as key, 'book rows per year, expected 753' as problem
from s group by s.fiscal_year having count(*) <> 753

union all
select c.fiscal_year || ' ' || c.level, 'expected ' || e.places * 7 || ' observations, found ' || c.n
from counts c inner join expected_counts e using (level)
where c.n <> e.places * 7

union all
select fy.fiscal_year || ' ' || e.level, 'no observations at this level'
from (select distinct fiscal_year from s) fy cross join expected_counts e
left join counts c on c.fiscal_year = fy.fiscal_year and c.level = e.level
where c.n is null

union all
select budget_code || ' ' || fiscal_year, 'book identities do not hold'
from s
where equalization_minimum + equalization_formula + equalization_performance <> equalization_total
   or conditional_current + conditional_capital <> conditional_total
   or special_current + special_capital <> special_total
   or equalization_total + conditional_current + special_current <> total_current
   or conditional_capital + special_capital + complementary_capital <> total_capital
   or total_current + total_capital <> total

union all
select place_id || ' ' || fiscal_year, 'grant types or current + capital do not sum to the total'
from totals
where by_grant <> total or by_class <> total

union all
select n.fiscal_year, 'national total ' || n.total || ' differs from the book ' || b.book
from national n
inner join (select fiscal_year, sum(total) as book from s group by 1) b using (fiscal_year)
where n.total <> b.book

union all
select st.fiscal_year || ' ' || st.figure, 'national figure outside the stated total'
from stated st
inner join national n using (fiscal_year)
where case st.figure
        when 'total'         then n.total
        when 'equalization'  then n.equalization
        when 'conditional'   then n.conditional
        when 'complementary' then n.complementary
      end not between st.lo and st.hi
