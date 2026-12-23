/*
  WFP's rainfall averages of the CHIRPS grid. Estimates: satellite images
  corrected with rain gauges, not a gauge's own reading. The monsoon is a
  'season', four months of a year, so no total for part of a year is ever
  labelled with the year alone.
*/

with rainfall as (
    select
        'wfp-rainfall-npl'                           as dataset_id,
        indicator_id,
        place_id,
        period_start,
        period_end,
        period_type,
        value_numeric,
        cast(null as varchar)                        as value_text,
        'millimetres'                                as unit_id,
        'estimate'                                   as status,
        case when calendar_month is null
            then cast([] as struct(dimension_id varchar, member_id varchar)[])
            else [struct_pack(dimension_id := 'calendar_month', member_id := calendar_month)]
        end                                          as dimensions
    from {{ ref('int_rainfall') }}
)

select * from rainfall
