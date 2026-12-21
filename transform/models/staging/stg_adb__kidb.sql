{{ config(materialized = 'view') }}

/*
  ADB Key Indicators Database, Nepal: one row per (ADB code, year) that
  carries a value. ADB marks a missing figure with an ellipsis; those rows
  are dropped here, since the raw table keeps them.

  The year. Every series here has REF_YEAR "Ending 15 July" (the connector
  rejects any other), so TIME_PERIOD Y is Nepal's fiscal year ending in July
  of Y: AD (Y-1)/Y, BS (Y+56)/(Y+57). Only the label is computed; dates come
  from np_fiscal_years in int_observations.

  Values are scaled from ADB's units of 10^UNIT_MULT to whole rupees and
  dollars here and nowhere else. Percentages are left as printed.
*/

with raw as (
    select
        trim(indicator)                          as adb_code,
        cast(time_period as integer)             as time_period,
        try_cast(trim(obs_value) as double)      as obs_value,
        trim(unit)                               as adb_unit,
        cast(unit_mult as integer)               as unit_mult,
        trim(obs_status)                         as obs_status,
        trim(ref_year)                           as ref_year,
        nullif(trim(base_year), '')              as base_year,
        trim(data_source)                        as data_source,
        nullif(trim(footnote), '')               as footnote,
        source_url
    from {{ source('raw_adb_kidb', 'observations') }}
)

select
    adb_code,
    time_period,
    cast(time_period + 56 as varchar) || '/'
        || lpad(cast((time_period + 57) % 100 as varchar), 2, '0')   as fiscal_year,
    obs_value * power(10, unit_mult)                                 as value,
    adb_unit,
    unit_mult,
    obs_status,
    ref_year,
    base_year,
    data_source,
    footnote,
    source_url
from raw
where obs_value is not null
