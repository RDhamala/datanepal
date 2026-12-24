/* ------------------------------ Customs, by partner and by HS chapter */

/*
  The Department of Customs' monthly trade workbooks: imports and exports for
  the fiscal year so far, split by partner country and by HS chapter. Only the
  splits are published. The totals are the ones NRB's monthly tables already
  publish (nrb-cmefs), so publishing them again would be a second copy of the
  same headline; assert_customs_trade_published checks the two agree and that
  the published parts add up to the total Customs states.

  Each observation carries both dimensions, the other one 'all': a partner's
  figure is for all goods, a chapter's for all partners.

  Dates come only from checked tables (ADR-0023): a year so far runs from
  Shrawan 1 to the end of its month in np_fiscal_months. A twelfth month would
  be the whole year, dated from np_fiscal_years. Values are printed in
  thousands of rupees and stored in rupees. Preliminary throughout.

  Release-index rules cover fiscal_year_to_date only. A twelfth month would
  add fiscal_year rows, and the indicators stay covered through months 1 to
  11, which remain published. A fiscal_year rule cannot be added before that
  row exists: test_each_reviewed_slice_resolves_to_published_values requires
  every rule to select published values. Add one when the first whole year
  publishes.
*/

with staged as (
    select
        s.*,
        case s.flow when 'imports' then 'customs_imports_npr'
                    when 'exports' then 'customs_exports_npr' end as indicator_id,
        case s.breakdown
            when 'chapter' then 'ch' || s.code
            when 'partner' then x.member_id
        end as member_id
    from {{ ref('stg_customs__trade') }} s
    left join {{ ref('customs_partner_crosswalk') }} x
        on s.breakdown = 'partner' and x.customs_name = s.code
    where s.breakdown in ('chapter', 'partner')
),

customs_trade as (
    select
        'customs-foreign-trade'                         as dataset_id,
        s.indicator_id,
        pi.place_id,
        coalesce(fy.period_start, ytd_start.period_start) as period_start,
        coalesce(fy.period_end, mo.period_end)          as period_end,
        case when s.month_number = 12 then 'fiscal_year'
             else 'fiscal_year_to_date' end             as period_type,
        round(s.value_thousand * 1000)                  as value_numeric,
        cast(null as varchar)                           as value_text,
        'npr_current'                                   as unit_id,
        'provisional'                                   as status,
        case s.breakdown
            when 'partner' then [
                struct_pack(dimension_id := 'hs_chapter', member_id := 'all'),
                struct_pack(dimension_id := 'partner_country', member_id := s.member_id)]
            else [
                struct_pack(dimension_id := 'hs_chapter', member_id := s.member_id),
                struct_pack(dimension_id := 'partner_country', member_id := 'all')]
        end                                             as dimensions
    from staged s
    left join {{ ref('np_fiscal_years') }} fy
        on s.month_number = 12 and fy.fiscal_year = s.fiscal_year
    left join {{ ref('np_fiscal_months') }} mo
        on s.month_number < 12
       and mo.fiscal_year = s.fiscal_year and mo.month_number = s.month_number
    left join {{ ref('np_fiscal_months') }} ytd_start
        on s.month_number < 12
       and ytd_start.fiscal_year = s.fiscal_year and ytd_start.month_number = 1
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
    where s.member_id is not null
      and ((s.month_number = 12 and fy.fiscal_year is not null)
        or (s.month_number < 12 and mo.fiscal_year is not null))
)

select * from customs_trade
