/*
  Nepal, 7 provinces, 77 districts and 753 local governments each carry one
  rate; districts and local governments also carry one count of people. Every
  figure has an interval that contains it, and Nepal's rate is the 20.27% NSO
  announced. A count of places catches a dropped province; the interval check
  catches a standard error read on the wrong scale.
*/
with published as (
    select o.indicator_id, p.place_type, o.value_numeric, i.*
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p using (place_id)
    left join {{ ref('observation_intervals') }} i using (observation_id)
    where o.dataset_id = 'nso-poverty-2023'
),

counts as (
    select
        indicator_id,
        case when place_type in ('country', 'province', 'district')
             then place_type else 'local' end as level,
        count(*) as n
    from published
    group by all
),

expected(indicator_id, level, n) as (
    values
        ('poverty_rate', 'country', 1),
        ('poverty_rate', 'province', 7),
        ('poverty_rate', 'district', 77),
        ('poverty_rate', 'local', 753),
        ('people_in_poverty', 'district', 77),
        ('people_in_poverty', 'local', 753)
)

select 'coverage: ' || coalesce(e.indicator_id, c.indicator_id) || ' '
       || coalesce(e.level, c.level) as problem
from expected e
full join counts c using (indicator_id, level)
where e.n is distinct from c.n

union all
select 'interval does not contain its estimate, or is missing'
from published
where lower_95 is null or not (value_numeric between lower_95 and upper_95)

union all
select 'national rate is not 20.27%'
from published
where place_type = 'country' and value_numeric <> 20.27
