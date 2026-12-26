{{ config(materialized = 'table') }}

/*
  Published ward figures, in the shape of `observations` less two things the
  platform's main table needs and this one does not: the observation_id hash,
  which is most of that file's size, and a companion dimension table, because
  dimension_key already names every member. The natural key is (dataset_id,
  indicator_id, place_id, period_start, period_end, dimension_key).

  Kept apart from `observations` because the site build loads that table whole
  into every worker. See docs/adr/0015.
*/

select
    dataset_id,
    indicator_id,
    place_id,
    period_start,
    period_end,
    period_type,
    value_numeric,
    unit_id,
    status,
    dimension_key
from {{ ref('int_ward_observations') }}
order by indicator_id, dimension_key, place_id
