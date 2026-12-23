/*
  WFP's retail food prices. WFP dates a month's price the 15th; the figure is
  for the month, so that is the period. The unit is the food's own.
*/

with food_prices as (
    select
        'wfp-food-prices'                            as dataset_id,
        'retail_food_price'                          as indicator_id,
        p.place_id,
        s.month_start                                as period_start,
        last_day(s.month_start)                      as period_end,
        'month'                                      as period_type,
        s.price_npr                                  as value_numeric,
        cast(null as varchar)                        as value_text,
        s.unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'food', member_id := s.food_id)] as dimensions
    from {{ ref('stg_wfp__food_prices') }} s
    inner join {{ ref('int_place_identifiers') }} p
        on p.id_system = 'wfp_market' and p.id_value = cast(s.wfp_market_id as varchar)
)

select * from food_prices
