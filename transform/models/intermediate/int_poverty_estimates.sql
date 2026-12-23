{{ config(materialized = 'table') }}

/*
  NSO's 2022/23 poverty estimates with the uncertainty NSO reports beside them.

  Two methods, never to be mixed. Nepal and the provinces are the Nepal Living
  Standards Survey's own rates, with the 95% interval NSO prints. Districts and
  local governments are modelled from the survey and the 2021 census, and NSO
  prints a mean squared error on the proportion scale instead of an interval.
  The standard error here is its square root, in the figure's own unit, and the
  interval is the usual normal approximation, held within 0 and 100%. That
  derivation is ours, so interval_basis says so.

  Only the rate and the number of people are published. The gap and severity
  wait on five values that differ between two copies of the report
  (docs/nso-estimates.md).
*/

with survey as (
    select
        'poverty_rate'               as indicator_id,
        pi.place_id,
        'percent'                    as unit_id,
        s.headcount_pct              as value_numeric,
        cast(null as double)         as standard_error,
        s.low_95                     as lower_95,
        s.high_95                    as upper_95,
        'published'                  as interval_basis
    from {{ ref('stg_nso_estimates__poverty_survey_2022_23') }} s
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = s.ocha_pcode
),

modelled as (
    select
        m.*,
        pi.place_id,
        sqrt(m.headcount_mse)                                        as se,
        greatest(m.headcount_pct / 100 - 1.96 * sqrt(m.headcount_mse), 0) as low,
        least(m.headcount_pct / 100 + 1.96 * sqrt(m.headcount_mse), 1)    as high
    from {{ ref('stg_nso_estimates__poverty_2023') }} m
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = m.ocha_pcode
)

select * from survey
union all
select
    'poverty_rate', place_id, 'percent', headcount_pct,
    round(100 * se, 2), round(100 * low, 2), round(100 * high, 2),
    'normal_approximation'
from modelled
union all
select
    'people_in_poverty', place_id, 'persons', cast(estimated_poor as double),
    round(reference_population * se),
    round(reference_population * low),
    round(reference_population * high),
    'normal_approximation'
from modelled
