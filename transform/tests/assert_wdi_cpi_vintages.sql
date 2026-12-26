-- Revisions must win immediately when WDI restores any of the nine years.
-- Also check for holes even if someone accidentally truncates the archive.
with years as (
    select unnest(generate_series(2017, 2025)) as yr
),
live as (
    select year as yr, value, status
    from {{ ref('stg_worldbank__indicators') }}
    where indicator_id = 'cpi_inflation_annual'
),
published as (
    select year(period_start) as yr, value_numeric, status
    from {{ ref('observations') }}
    where dataset_id = 'worldbank-npl' and indicator_id = 'cpi_inflation_annual'
)

select y.yr
from years y
left join live l on l.yr = y.yr
left join published p on p.yr = y.yr
where (p.value_numeric is null or
       (l.yr is not null and (p.value_numeric is distinct from l.value
                             or p.status is distinct from l.status)))
  and not exists (
      select 1 from {{ ref('expected_withdrawals') }} e
      where e.dataset_id = 'worldbank-npl' and e.indicator_id = 'cpi_inflation_annual'
        and (e.period_start is null or year(e.period_start) = y.yr)
  )
