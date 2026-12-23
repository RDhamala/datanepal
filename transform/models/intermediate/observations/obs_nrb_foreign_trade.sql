/* ------------------------------------------------------ merchandise trade */

/*
  NRB's customs-based merchandise trade: exports and imports by partner and by
  SITC section, and the balance by partner. A total carries its 'all' members,
  so nothing here is a bare row that a sum could double-count by accident.

  Exports to China by goods are missing for 2075/76 in NRB's own file; that
  year's total is present. Amounts arrive in million rupees. Years reach dates
  through np_fiscal_years on an inner join, as for the CPI.
*/

with nrb_foreign_trade as (
    select
        'nrb-foreign-trade'                         as dataset_id,
        case s.flow
            when 'exports' then 'merchandise_exports_npr'
            when 'imports' then 'merchandise_imports_npr'
            when 'balance' then 'merchandise_trade_balance_npr'
        end                                         as indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.value_mn_npr * 1000000                    as value_numeric,
        cast(null as varchar)                       as value_text,
        'npr_current'                               as unit_id,
        case when s.flag = 'P' then 'provisional' else 'actual' end as status,
        case
            when s.flow = 'balance'
                then [struct_pack(dimension_id := 'trade_partner', member_id := s.trade_partner)]
            else [
                struct_pack(dimension_id := 'trade_partner', member_id := s.trade_partner),
                struct_pack(dimension_id := 'goods_group', member_id := s.goods_group)
            ]
        end                                         as dimensions
    from {{ ref('stg_nrb__foreign_trade') }} s
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
)

select * from nrb_foreign_trade
