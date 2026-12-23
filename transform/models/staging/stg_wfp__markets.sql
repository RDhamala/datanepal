{{ config(materialized = 'view') }}

/* The markets being priced, as WFP names and places them in its newest month. */

select
    wfp_market_id,
    arg_max(market_name, month_start) as market_name,
    arg_max(latitude, month_start)    as latitude,
    arg_max(longitude, month_start)   as longitude
from {{ ref('stg_wfp__food_prices') }}
group by wfp_market_id
