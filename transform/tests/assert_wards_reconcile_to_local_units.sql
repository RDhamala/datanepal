{{ config(severity = 'error', error_if = '>0') }}

/*
  Every ward figure adds up to the local-government figure already published.

  The two come from different NSO files -- 70 ward workbooks against the
  per-province tables and longform CSVs -- so agreement here is a check on
  both, not on one copied twice. It compares every additive indicator under
  every dimension key, for all 753 units, in both directions: a ward figure
  with no published counterpart fails, and so does a published local figure of
  the same indicator that the wards do not cover.

  Rates are not summed. They are recomputed from the summed counts instead.
*/

with ward_sums as (
    select
        parent_place_id as place_id,
        indicator_id,
        dimension_key,
        sum(value_numeric) as wards
    from {{ ref('int_ward_observations') }}
    where indicator_id <> 'literacy_rate'
    group by all
    union all
    select
        parent_place_id,
        'literacy_rate',
        dimension_key,
        100.0 * sum(value_numeric) filter (where indicator_id = 'literate_population')
            / sum(value_numeric) filter (where indicator_id = 'population_5plus')
    from {{ ref('int_ward_observations') }}
    where indicator_id in ('literate_population', 'population_5plus')
      and dimension_key in ('sex=all', 'sex=male', 'sex=female')
    group by all
),

local_units as (
    select o.place_id, o.indicator_id, o.dimension_key, o.value_numeric as published
    from {{ ref('int_observations') }} o
    inner join {{ ref('int_places') }} p using (place_id)
    where o.dataset_id = 'nso-nphc-2021'
      and p.place_type in ('metropolitan', 'sub_metropolitan',
                           'municipality', 'rural_municipality')
      and o.indicator_id in (select distinct indicator_id from ward_sums)
)

select
    coalesce(w.place_id, l.place_id)           as place_id,
    coalesce(w.indicator_id, l.indicator_id)   as indicator_id,
    coalesce(w.dimension_key, l.dimension_key) as dimension_key,
    w.wards,
    l.published
from ward_sums w
full outer join local_units l
    on l.place_id = w.place_id
   and l.indicator_id = w.indicator_id
   and l.dimension_key = w.dimension_key
where w.wards is null
   or l.published is null
   or abs(w.wards - l.published) > 1e-6
