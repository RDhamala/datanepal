{{ config(materialized = 'table') }}

/*
  The uncertainty of an estimate, one row per observation that has one.

  A side table like observation_dimensions, so the fact table keeps its shape
  and an observation with no reported uncertainty simply has no row
  (docs/adr/0017).
*/

select
    o.observation_id,
    e.standard_error,
    e.lower_95,
    e.upper_95,
    e.interval_basis
from {{ ref('int_poverty_estimates') }} e
inner join {{ ref('int_observations') }} o
    on o.dataset_id = 'nso-poverty-2023'
   and o.indicator_id = e.indicator_id
   and o.place_id = e.place_id

union all

-- NSO's own standard errors and 95% limits for local holding area (M2).
select o.observation_id, cast(l.area_se as double), cast(l.area_low as double),
       cast(l.area_high as double), 'published'
from {{ ref('stg_nso_estimates__agriculture_local_2021_22') }} l
inner join {{ ref('int_nsca_places') }} n
    on n.source_table = 'technical report' and n.ocha_pcode = l.ocha_pcode
inner join {{ ref('int_observations') }} o
    on o.dataset_id = 'nso-nsca-2021-22'
   and o.indicator_id = 'agricultural_holding_area'
   and o.place_id = n.place_id

order by observation_id
