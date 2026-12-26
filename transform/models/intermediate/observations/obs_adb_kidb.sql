/* ------------------------------------------- ADB Key Indicators Database */

/*
  NSO's national accounts and NRB's current account, as ADB's Key
  Indicators Database compiles them: one dataset per producing agency
  (adb-kidb-nso, adb-kidb-nrb), with ADB as where the copy came from.
  adb_kidb_series says which codes publish and as what; codes fetched only
  for checking (GDP, GVA, net taxes, merchandise trade) carry publish = false and stop here.

  National only, no dimensions. Years reach dates through the cited
  np_fiscal_years seed on an inner join, as for NRB's CPI, so years before
  2075/76 stay in staging; assert_adb_kidb_is_total checks every dateable
  year is published. ADB flags P (provisional) on none of these series
  today, B (break in series) only before the seeded years; a B would
  publish as actual, with the break noted in the catalog caveats.
*/

with adb_kidb as (
    select
        m.dataset_id,
        m.indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        m.unit_id,
        case when s.obs_status = 'P' then 'provisional' else 'actual' end as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('stg_adb__kidb') }} s
    inner join {{ ref('adb_kidb_series') }} m on m.adb_code = s.adb_code and m.publish
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
)

select * from adb_kidb
