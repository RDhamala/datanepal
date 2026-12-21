{{ config(severity = 'error', error_if = '>0') }}

/*
  ADB's KIDB series reach the published table whole, or the build fails.

  int_observations joins staging to adb_kidb_series and np_fiscal_years on
  inner joins, so a code missing from either list, or a year the seed cannot
  date, falls out without an error. This counts what should arrive:

  - the connector's series and adb_kidb_series name the same codes, in both
    directions, so a code added in one place and not the other fails here;
  - every staged value of a published code in a year np_fiscal_years can date
    is published, exactly once;
  - the newest year, 2081/82 (TIME_PERIOD 2025), is among them, so a seed that
    has fallen behind, or an ADB release that lost its latest year, fails.
*/

with raw_codes as (
    select distinct trim(indicator) as adb_code
    from {{ source('raw_adb_kidb', 'observations') }}
),
seed as (select * from {{ ref('adb_kidb_series') }}),
dateable as (
    select m.dataset_id, s.adb_code, s.fiscal_year
    from {{ ref('stg_adb__kidb') }} s
    inner join seed m on m.adb_code = s.adb_code and m.publish
    inner join {{ ref('np_fiscal_years') }} using (fiscal_year)
),
published as (
    select dataset_id, indicator_id, period_start
    from {{ ref('int_observations') }}
    where dataset_id in ('adb-kidb-nso', 'adb-kidb-nrb')
)

select adb_code as key, 'fetched but not in adb_kidb_series' as problem
from raw_codes where adb_code not in (select adb_code from seed)

union all
select adb_code, 'in adb_kidb_series but never fetched'
from seed where adb_code not in (select adb_code from raw_codes)

union all
select d.dataset_id,
       'staged ' || d.n || ' dateable values, published ' || coalesce(p.n, 0)
from (select dataset_id, count(*) as n from dateable group by 1) d
left join (select dataset_id, count(*) as n from published group by 1) p using (dataset_id)
where d.n <> coalesce(p.n, 0)

union all
select indicator_id || ' ' || cast(period_start as varchar), 'published twice'
from published group by indicator_id, period_start having count(*) > 1

union all
select 'newest year', '2081/82 is not dateable and published for every published code'
where (select count(distinct adb_code) from dateable where fiscal_year = '2081/82')
   <> (select count(*) from seed where publish)
