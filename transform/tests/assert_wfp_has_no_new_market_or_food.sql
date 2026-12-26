{{ config(severity = 'warn') }}

/*
  WFP has started pricing something this build leaves out. A warning: nothing
  published is wrong, but a new market needs a row in wfp_market_crosswalk and
  a new food a dimension member and a unit in the connector. From 2020, because
  the older survey's district-named markets ran until December 2019.
*/

select distinct 'market' as kind, market_id as id, market as name
from {{ source('raw_wfp_food_prices', 'prices') }}
where cast(price_date as date) >= date '2020-01-01'
  and market_id not in (select wfp_market_id from {{ ref('wfp_market_crosswalk') }})
union all
select distinct 'food', commodity_id, commodity
from {{ source('raw_wfp_food_prices', 'prices') }}
where cast(price_date as date) >= date '2020-01-01'
  and commodity not in (
      select name_en from {{ ref('seed_dimension_members') }} where dimension_id = 'food'
  )
