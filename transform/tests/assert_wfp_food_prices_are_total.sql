{{ config(severity = 'error', error_if = '>0') }}

/*
  Every price WFP's survey holds reaches observations, on the right town.

  - 25 markets and 24 foods, the survey's own numbers. The joins on the way are
    inner, so a market that lost its crosswalk row would vanish without this.
  - As many observations as staged prices.
  - WFP's name for each market still matches the name its crosswalk row was
    checked against. A reused id would put one town's prices on another.
  - Each market's point lies within half a degree of its local unit's centre, and all
    seven provinces have one. The exact check, that WFP's point falls inside the
    local unit's boundary and in the district WFP names, was made for all 25
    when the crosswalk was written (docs/adr/0020).
*/

with prices as (select * from {{ ref('stg_wfp__food_prices') }}),

markets as (
    select m.*, u.center_lat as unit_lat, u.center_lon as unit_lon, u.ocha_pcode as unit_pcode
    from {{ ref('places') }} m
    inner join {{ ref('places') }} u on u.place_id = m.parent_place_id
    where m.place_type = 'market'
),

published as (
    select * from {{ ref('observations') }} where dataset_id = 'wfp-food-prices'
)

select 'markets' as key, count(distinct place_id) || ' published, expected 25' as problem
from published
having count(distinct place_id) <> 25

union all
select 'foods', count(distinct dimension_key) || ' published, expected 24'
from published
having count(distinct dimension_key) <> 24

union all
select 'rows', (select count(*) from published) || ' published of ' || count(*) || ' staged'
from prices
having count(*) <> (select count(*) from published)

union all
select distinct 'market ' || p.wfp_market_id,
       'WFP now calls it ' || p.market_name || ', the crosswalk says ' || x.market_name
from prices p
inner join {{ ref('wfp_market_crosswalk') }} x using (wfp_market_id)
where p.market_name <> x.market_name

union all
select name_en, 'is far from ' || unit_pcode
from markets
where unit_lat is null
   or abs(center_lat - unit_lat) > 0.5 or abs(center_lon - unit_lon) > 0.5

union all
select 'provinces', count(distinct substr(unit_pcode, 1, 4)) || ' have a market, expected 7'
from markets
having count(distinct substr(unit_pcode, 1, 4)) <> 7
