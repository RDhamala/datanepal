{{ config(severity = 'error', error_if = '>0') }}

/*
  Every row the NRB workbook yielded must publish. The intermediate model
  reaches places through the crosswalk and dates through the cited
  np_fiscal_years seed, both on inner joins -- so a misspelled block or a
  fiscal year the seed does not hold vanishes without an error. That is the
  partial load this platform fears most: every surviving figure stays
  individually correct while a province or a year is simply gone.

  - published observations equal staging rows, one for one;
  - exactly 8 places: the 7 provinces and Nepal (externally known counts);
  - every place carries the same fiscal years;
  - each year's 7 provinces sum to the national figure, within a rupee per
    million -- the workbook allocates taxes less subsidies to provinces, so
    this is an identity of the source, not an approximation.
*/

with staged as (select * from {{ ref('stg_nrb__provincial_gdp') }}),
published as (
    select o.place_id, p.place_type, o.period_start, o.value_numeric
    from {{ ref('int_observations') }} o
    inner join {{ ref('int_places') }} p using (place_id)
    where o.dataset_id = 'nrb-provincial-gdp'
)

select 'row count' as key,
       'staged ' || (select count(*) from staged)
       || ' rows, published ' || (select count(*) from published) as problem
where (select count(*) from staged) <> (select count(*) from published)

union all
select 'places', 'expected 7 provinces and Nepal, found ' ||
       count(distinct case when place_type = 'province' then place_id end) || ' provinces, ' ||
       count(distinct case when place_type = 'country' then place_id end) || ' countries'
from published
having count(distinct case when place_type = 'province' then place_id end) <> 7
    or count(distinct case when place_type = 'country' then place_id end) <> 1

union all
select cast(period_start as varchar), 'has ' || count(*) || ' observations, expected 8'
from published
group by period_start
having count(*) <> 8

union all
select cast(p.period_start as varchar),
       'provinces sum to ' || sum(p.value_numeric) || ' against national ' || max(n.value_numeric)
from published p
inner join published n
    on n.period_start = p.period_start and n.place_type = 'country'
where p.place_type = 'province'
group by p.period_start
having abs(sum(p.value_numeric) - max(n.value_numeric)) > greatest(1000000, max(n.value_numeric) * 1e-6)
