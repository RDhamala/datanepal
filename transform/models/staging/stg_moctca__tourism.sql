{{ config(materialized = 'view') }}

/*
  MoCTCA's Nepal Tourism Statistics 2025, one row per figure. period is a
  calendar year ('2025') or, for earnings, a fiscal year in Bikram Sambat
  ('2081/82'). month is set only for arrivals by month. breakdown names the
  one dimension a row is split by, member its value; sex is set only for
  mountaineering permits. Earnings arrive in millions. The connector checked
  every table against its printed totals before loading.
*/

select
    trim(measure)                                   as measure,
    trim(period)                                    as period,
    case when regexp_matches(trim(period), '^\d{4}$')
         then cast(trim(period) as integer) end     as year,
    cast(month as integer)                          as month,
    nullif(trim(breakdown), '')                     as breakdown,
    trim(member)                                    as member,
    nullif(trim(member_name), '')                   as member_name,
    nullif(trim(sex), '')                           as sex,
    cast(value as double)                           as value,
    trim(unit)                                      as unit,
    sheet,
    source_url
from {{ source('raw_moctca_tourism', 'tourism_figures') }}
