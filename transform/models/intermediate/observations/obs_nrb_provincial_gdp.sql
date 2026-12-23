/* ------------------------------------------------- provincial accounts */

/*
  NRB's compilation of NSO's provincial accounts: GDP at producers' prices
  at current prices, per province and nationally, per fiscal year. The
  workbook prints millions of rupees; the platform publishes rupees, as the
  budget tables already do, so the figure is scaled here and nowhere else.

  Blocks reach the spine through nrb_province_crosswalk (the workbook's own
  spellings differ from the spine's), and fiscal years through the cited
  np_fiscal_years seed, never a computed date. Both joins are inner, so a
  block or year that fails to resolve drops out silently HERE -- which is
  why assert_nrb_provincial_gdp_is_total counts staging rows against
  published rows and fails the build on any difference.

  The file marks its newest year P (preliminary) and the one before R
  (revised). R is still an actual -- a revised national account is the
  account -- while P becomes status 'provisional' so the page says so.
*/

with nrb_provincial_gdp as (
    select
        'nrb-provincial-gdp'                        as dataset_id,
        'gdp_current_npr'                           as indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        cast(s.gdp_mn_npr * 1000000 as double)      as value_numeric,
        cast(null as varchar)                       as value_text,
        'npr_current'                               as unit_id,
        case when s.flag = 'P' then 'provisional' else 'actual' end as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('stg_nrb__provincial_gdp') }} s
    inner join {{ ref('nrb_province_crosswalk') }} x on x.nrb_block = s.block
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = x.ocha_pcode
)

select * from nrb_provincial_gdp
