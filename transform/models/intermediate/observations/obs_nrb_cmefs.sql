/* ------------------------------------------- NRB, the latest months */

/*
  Nepal Rastra Bank's monthly Current Macroeconomic and Financial Situation
  tables: what the bank publishes about a month within weeks of its end,
  where its Database on Nepalese Economy and ADB's KIDB carry whole years
  only. Published from it, and nowhere else:

  - remittances, the current account in rupees and the overall balance of
    payments, by fiscal year and for the fiscal year so far;
  - exports, imports and the trade balance for the fiscal year so far, on the
    indicators nrb-foreign-trade carries by whole year, with the same
    "all" members so a slice of the year never reads as a breakdown;
  - consumer price inflation on the same month a year earlier, and foreign
    exchange reserves, by Nepali month.

  Whole-year trade and the current account as a share of GDP are not taken
  from here: nrb-foreign-trade and adb-kidb-nrb publish them already, and
  assert_nrb_cmefs_agrees_with_annual_sources checks the tables agree.

  Dates come only from cited or checked tables (ADR-0011, ADR-0023): a year
  from np_fiscal_years, a month from np_fiscal_months, and a fiscal year so
  far runs from Shrawan 1 to the end of its latest month. A year so far that
  has reached Ashadh is the whole year and is not published as a part of it.
  Values are printed in millions; they are stored in rupees or dollars.
*/

with map as (
    select * from (values
        ('bop_annual',       'current_account',  'current_account_balance_npr',             'npr_current', 1e6, 'fiscal_year',         cast(null as varchar)),
        ('bop_annual',       'bop',              'balance_of_payments_npr',                 'npr_current', 1e6, 'fiscal_year',         null),
        ('bop_annual',       'remittances',      'workers_remittances_npr',                 'npr_current', 1e6, 'fiscal_year',         null),
        ('bop_monthly',      'current_account',  'current_account_balance_npr',             'npr_current', 1e6, 'fiscal_year_to_date', null),
        ('bop_monthly',      'bop',              'balance_of_payments_npr',                 'npr_current', 1e6, 'fiscal_year_to_date', null),
        ('bop_monthly',      'remittances',      'workers_remittances_npr',                 'npr_current', 1e6, 'fiscal_year_to_date', null),
        ('trade_monthly',    'exports',          'merchandise_exports_npr',                 'npr_current', 1e6, 'fiscal_year_to_date', 'trade'),
        ('trade_monthly',    'imports',          'merchandise_imports_npr',                 'npr_current', 1e6, 'fiscal_year_to_date', 'trade'),
        ('trade_monthly',    'trade_balance',    'merchandise_trade_balance_npr',           'npr_current', 1e6, 'fiscal_year_to_date', 'balance'),
        ('prices',           'cpi_yoy_all',      'cpi_inflation_monthly',                   'percent',     1,   'month',               'all'),
        ('prices',           'cpi_yoy_food',     'cpi_inflation_monthly',                   'percent',     1,   'month',               'food_beverages'),
        ('prices',           'cpi_yoy_nonfood',  'cpi_inflation_monthly',                   'percent',     1,   'month',               'non_food_services'),
        ('reserves_monthly', 'reserves_usd_m',   'foreign_exchange_reserves_usd',           'usd_current', 1e6, 'month',               null),
        ('reserves_monthly', 'import_months',    'foreign_exchange_reserves_import_months', 'months',      1,   'month',               null)
    ) as t(annex, series, indicator_id, unit_id, scale, period_type, dims)
),

nrb_cmefs as (
    select
        'nrb-cmefs'                                 as dataset_id,
        m.indicator_id,
        pi.place_id,
        coalesce(fy.period_start, ytd_start.period_start, mo.period_start) as period_start,
        coalesce(fy.period_end, mo.period_end)      as period_end,
        m.period_type,
        case when m.scale = 1 then s.value else round(s.value * m.scale) end as value_numeric,
        cast(null as varchar)                       as value_text,
        m.unit_id,
        case when s.provisional then 'provisional' else 'actual' end as status,
        case m.dims
            when 'trade' then [
                struct_pack(dimension_id := 'goods_group', member_id := 'all'),
                struct_pack(dimension_id := 'trade_partner', member_id := 'all')]
            when 'balance' then [
                struct_pack(dimension_id := 'trade_partner', member_id := 'all')]
            when 'all' then [struct_pack(dimension_id := 'cpi_group', member_id := 'all')]
            when 'food_beverages' then [struct_pack(dimension_id := 'cpi_group', member_id := 'food_beverages')]
            when 'non_food_services' then [struct_pack(dimension_id := 'cpi_group', member_id := 'non_food_services')]
            else cast([] as struct(dimension_id varchar, member_id varchar)[])
        end                                         as dimensions
    from {{ ref('stg_nrb__cmefs') }} s
    inner join map m using (annex, series)
    left join {{ ref('np_fiscal_years') }} fy
        on m.period_type = 'fiscal_year' and fy.fiscal_year = s.fiscal_year
    left join {{ ref('np_fiscal_months') }} mo
        on m.period_type <> 'fiscal_year'
       and mo.fiscal_year = s.fiscal_year and mo.month_number = s.month_number
    left join {{ ref('np_fiscal_months') }} ytd_start
        on m.period_type = 'fiscal_year_to_date'
       and ytd_start.fiscal_year = s.fiscal_year and ytd_start.month_number = 1
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
    where (m.period_type = 'fiscal_year' and fy.fiscal_year is not null)
       or (m.period_type = 'month' and mo.fiscal_year is not null)
       or (m.period_type = 'fiscal_year_to_date' and mo.fiscal_year is not null
           and s.month_number < 12)
)

select * from nrb_cmefs
