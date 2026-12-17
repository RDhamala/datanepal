-- Nepal's CPI is published annually, and the staged series ran to 2025 when
-- this was written. On 2026-12-17 the World Bank's WDI December update was
-- caught mid-publish serving 2017-2025 as explicit nulls: 52 rows survived
-- every row-count floor while the newest nine years of inflation vanished.
-- The connector now refuses such a fetch before it can replace the raw
-- (NEWEST_YEAR_FLOORS in ingestion/sources/worldbank.py); this asserts the
-- same external expectation against whatever actually reached the warehouse,
-- so a refresh cannot publish a CPI series that has quietly retreated years
-- backwards. Fails rows when the newest staged CPI year is before 2024.

select max(year) as newest_year
from {{ ref('stg_worldbank__indicators') }}
where indicator_id = 'cpi_inflation_annual'
having max(year) < 2024
