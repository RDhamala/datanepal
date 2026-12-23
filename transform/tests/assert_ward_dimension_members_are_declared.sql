{{ config(severity = 'error', error_if = '>0') }}

/*
  The rule assert_dimension_members_are_declared holds `observations` to,
  applied to ward_observations, which has no companion dimension table: every
  member named in a dimension_key exists in dimension_members.
*/

with keys as (
    select distinct dimension_key from {{ ref('ward_observations') }}
),

members as (
    select
        dimension_key,
        split_part(part, '=', 1) as dimension_id,
        split_part(part, '=', 2) as member_id
    from keys
    cross join unnest(string_split(dimension_key, '|')) as t(part)
)

select m.*
from members m
left join {{ ref('dimension_members') }} dm using (dimension_id, member_id)
where dm.member_id is null
