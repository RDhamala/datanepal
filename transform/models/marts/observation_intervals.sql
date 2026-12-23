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
order by o.observation_id
