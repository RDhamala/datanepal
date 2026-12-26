{{ config(severity = 'error', error_if = '>0') }}

/*
  ADB's copy of NSO's GDP must equal the GDP the platform already publishes
  from NRB (nrb-provincial-gdp, national row), year for year.

  This is the external check on the whole ADB mapping, not just on GDP: it is
  what established that ADB's TIME_PERIOD Y means the fiscal year ending in
  July of Y. If ADB ever relabelled its years, or the staging rule drifted,
  every year would be off by one and every figure would still look plausible.
  Here it would fail, because GDP grows every year but one.

  ADB prints millions to three decimals and NRB's workbook carries more, so
  agreement is to 0.001 percent. Every overlapping year must be compared:
  a join that silently matched nothing would otherwise pass.
*/

with adb as (
    select s.fiscal_year, s.value
    from {{ ref('stg_adb__kidb') }} s
    where s.adb_code = 'NGDP_XDC'
),
nrb as (
    select fy.fiscal_year, o.value_numeric as value
    from {{ ref('int_observations') }} o
    inner join {{ ref('np_fiscal_years') }} fy
        on fy.period_start = o.period_start and fy.period_end = o.period_end
    inner join {{ ref('int_places') }} p on p.place_id = o.place_id
    where o.dataset_id = 'nrb-provincial-gdp'
      and o.indicator_id = 'gdp_current_npr'
      and p.place_type = 'country'
),
compared as (
    select fiscal_year, adb.value as adb_value, nrb.value as nrb_value
    from adb inner join nrb using (fiscal_year)
)

select fiscal_year, 'ADB ' || adb_value || ' vs NRB ' || nrb_value as problem
from compared
where abs(adb_value - nrb_value) > 0.00001 * nrb_value

union all
select 'overlap', 'only ' || count(*) || ' fiscal years compared, expected at least 7'
from compared having count(*) < 7
