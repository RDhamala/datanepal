/*
  Disaster records from the BIPAD portal. Districts and above by year; local
  governments as one total for 2018 to 2022 (ADR-0018).
*/

with disaster_records as (
    select
        'bipad-incidents'                            as dataset_id,
        indicator_id,
        place_id,
        period_start,
        period_end,
        period_type,
        value_numeric,
        cast(null as varchar)                        as value_text,
        unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'hazard', member_id := hazard)] as dimensions
    from {{ ref('int_disaster_records') }}
)

select * from disaster_records
