/*
  Where people living in each place in 2021 had come from.

  Two measures that must not be divided by each other: last home (8,437,090
  people came from another local unit) and birthplace (8,302,938 were born in
  one). Reason, origin and years since the move describe the first only.

  Detail this file folds away: whether a former home was a rural or an urban
  municipality, and the ecological belt of a birthplace. Sex is published for
  last home and reason. Origin, years since the move and birthplace carry
  sex=all alone: birthplace has to match the ward figures key for key, and NSO
  gives those for both sexes only.
*/

with located as (
    select a.dimension_id, a.sex, a.member_id, a.persons, pl.place_id
    from {{ ref('stg_nso__census_migration') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
),

folded as (
    select
        place_id,
        sex,
        case dimension_id
            when 'previous_residence' then 'population_by_former_home'
            when 'previous_province'  then 'movers_by_former_province'
            when 'reason_for_moving'  then 'movers_by_reason'
            when 'length_of_stay'     then 'movers_by_length_of_stay'
            when 'birthplace'         then 'population_by_birthplace'
        end as indicator_id,
        case dimension_id
            when 'previous_residence' then 'former_home'
            when 'previous_province'  then 'former_province'
            when 'reason_for_moving'  then 'move_reason'
            when 'length_of_stay'     then 'length_of_stay'
            when 'birthplace'         then 'birthplace'
        end as axis,
        case
            when dimension_id = 'birthplace'
                 and (member_id = 'same_district' or member_id like 'other_district%')
                then 'elsewhere_in_nepal'
            when dimension_id = 'previous_residence' and member_id like 'same_district%'
                then 'same_district'
            when dimension_id = 'previous_residence' and member_id like 'other_district%'
                then 'other_district'
            else member_id
        end as member_id,
        sum(persons) as persons
    from located
    group by all
),

counts as (
    select
        indicator_id,
        place_id,
        cast(persons as double) as value_numeric,
        'persons'               as unit_id,
        [
            struct_pack(dimension_id := axis, member_id := member_id),
            struct_pack(dimension_id := 'sex', member_id := sex)
        ]                       as dimensions
    from folded
    where sex = 'all' or axis in ('former_home', 'move_reason')
),

rates as (
    select
        'moved_within_nepal_rate' as indicator_id,
        place_id,
        100.0 * sum(persons) filter (where member_id in ('same_district', 'other_district'))
            / max(persons) filter (where member_id = 'all') as value_numeric,
        'percent'                 as unit_id,
        [struct_pack(dimension_id := 'sex', member_id := sex)] as dimensions
    from folded
    where axis = 'former_home'
    group by place_id, sex
)

select
    'nso-nphc-2021'       as dataset_id,
    indicator_id,
    place_id,
    date '2021-11-25'     as period_start,
    date '2021-11-25'     as period_end,
    'instant'             as period_type,
    value_numeric,
    cast(null as varchar) as value_text,
    unit_id,
    'actual'              as status,
    dimensions
from (select * from counts union all by name select * from rates)
