/*
  Registered health facilities, one set per dated reading of the registry. The
  period is the day the list was read: it is a standing register, with no
  reference date of its own.
*/

with health_facilities as (
    select
        'mohp-nhfr'                                  as dataset_id,
        'health_facilities'                          as indicator_id,
        place_id,
        recorded_on                                  as period_start,
        recorded_on                                  as period_end,
        'instant'                                    as period_type,
        cast(facilities as double)                   as value_numeric,
        cast(null as varchar)                        as value_text,
        'count'                                      as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := 'facility_type', member_id := facility_type),
            struct_pack(dimension_id := 'operator', member_id := operator)
        ]                                            as dimensions
    from {{ ref('int_health_facilities') }}
)

select * from health_facilities
