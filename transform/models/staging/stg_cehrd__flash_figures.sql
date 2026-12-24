{{ config(materialized = 'view') }}

/*
  CEHRD's Flash I figures, typed, with each local government's name split into
  a base name and the unit type its own suffix states. The type is what the
  place match requires to agree with the spine, so "Bhojpur Municipality"
  can never be paired with a rural municipality of the same name.

  An edition is the Nepali academic year it is named for, Baisakh 1 to the end
  of Chaitra: 2081 is 13 April 2024 to 13 April 2025. Flash I is entered at the
  start of that year.
*/

with typed as (
    select
        row_id,
        edition,
        academic_year,
        annex_table,
        cast(row_index as integer)               as row_index,
        row_level,
        trim(province_name)                      as province_name,
        nullif(trim(district_name), '')          as district_name,
        nullif(trim(local_name), '')             as local_name,
        indicator,
        school_level,
        management,
        sex,
        cast(value as double)                    as value,
        source_column
    from {{ source('raw_cehrd_flash', 'flash_figures') }}
)

select
    t.*,
    case edition
        when '2081' then date '2024-04-13'
        when '2082' then date '2025-04-14'
    end                                          as period_start,
    case edition
        when '2081' then date '2025-04-13'
        when '2082' then date '2026-04-13'
    end                                          as period_end,
    case
        when local_name is null then null
        when regexp_matches(local_name, '(?i) sub[- ]?metropolitan city$') then 'sub_metropolitan'
        when regexp_matches(local_name, '(?i) metropolitan city$') then 'metropolitan'
        when regexp_matches(local_name, '(?i) rural municipality$') then 'rural_municipality'
        when regexp_matches(local_name, '(?i) municipality$') then 'municipality'
    end                                          as unit_type,
    trim(regexp_replace(
        local_name,
        '(?i) (sub[- ]?metropolitan city|metropolitan city|rural municipality|municipality)$',
        ''
    ))                                           as base_name
from typed t
