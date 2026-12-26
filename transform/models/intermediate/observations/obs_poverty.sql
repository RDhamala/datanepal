/*
  NSO's poverty estimates for the survey year, July 2022 to June 2023. The
  dates are the survey's own, not the fiscal year's, which starts mid-month.
  Every figure is an estimate; observation_intervals says how firm it is.
*/

with poverty_estimates as (
    select
        'nso-poverty-2023'                           as dataset_id,
        indicator_id,
        place_id,
        date '2022-07-01'                            as period_start,
        date '2023-06-30'                            as period_end,
        'multi_year'                                 as period_type,
        value_numeric,
        cast(null as varchar)                        as value_text,
        unit_id,
        'estimate'                                   as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('int_poverty_estimates') }}
)

select * from poverty_estimates
