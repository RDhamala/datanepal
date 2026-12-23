{{ config(materialized = 'view') }}

/*
  WFP's retail prices from the survey that began in April 2019, one row per
  market, food and month.

  Left out, though the raw table holds them:
  - everything before April 2019: two foods, in a handful of districts that
    changed from year to year;
  - 2019 rows under district names (Kaski, Rupandehi), where the old survey ran
    beside the new one for nine months. They are not in the crosswalk;
  - fuel, priced in seven places for nine months of 2014 and 2015.
  assert_wfp_food_prices_are_total warns when a new market or food appears.
*/

select
    p.market_id                                       as wfp_market_id,
    trim(p.market)                                    as market_name,
    cast(date_trunc('month', cast(p.price_date as date)) as date) as month_start,
    trim(both '_' from regexp_replace(lower(p.commodity), '[^a-z0-9]+', '_', 'g')) as food_id,
    trim(p.commodity)                                 as food_name,
    case p.unit
        when 'KG'    then 'npr_per_kg'
        when 'L'     then 'npr_per_litre'
        when 'Dozen' then 'npr_per_dozen'
        when 'Unit'  then 'npr_each'
    end                                               as unit_id,
    cast(p.price_npr as double)                       as price_npr,
    p.latitude,
    p.longitude,
    trim(p.admin2)                                    as wfp_district
from {{ source('raw_wfp_food_prices', 'prices') }} p
where cast(p.price_date as date) >= date '2019-04-01'
  and p.category <> 'non-food'
  and p.market_id in (select wfp_market_id from {{ ref('wfp_market_crosswalk') }})
