/* --------------------------------------------------------------- prices */

/*
  NRB's National Consumer Price Index: annual average inflation by Nepal's
  fiscal year, overall and for food and non-food, as NRB prints it. A rate,
  status 'actual'. Distinct from the World Bank's calendar-year
  cpi_inflation_annual, which is compiled from the same index on another
  period: different observations of related things, never averaged together.

  Years reach dates only through the cited np_fiscal_years seed, on an inner
  join, so years the seed does not yet hold (before 2075/76) stay in staging
  and are not published. assert_nrb_cpi_is_total checks that every year the
  seed does hold is published, in all three groups.
*/

with nrb_cpi as (
    select
        'nrb-cpi'                                   as dataset_id,
        'cpi_inflation_fiscal_year'                 as indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.pct_change                                as value_numeric,
        cast(null as varchar)                       as value_text,
        'percent'                                   as unit_id,
        'actual'                                    as status,
        [struct_pack(dimension_id := 'cpi_group', member_id := s.cpi_group)] as dimensions
    from {{ ref('stg_nrb__cpi_national') }} s
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
)

select * from nrb_cpi
