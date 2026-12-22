-- Reconstruct the identity component from the published bridge. A valid
-- member on the wrong axis, or a lost row, changes which slice we cite.
with members as (
    select b.observation_id,
           string_agg(b.dimension_id || '=' || b.member_id, '|'
                      order by b.dimension_id || '=' || b.member_id) as rebuilt,
           count(*) as links,
           count(distinct b.dimension_id) as axes,
           count(m.member_id) as matched
    from {{ ref('observation_dimensions') }} b
    left join {{ ref('dimension_members') }} m using (dimension_id, member_id)
    group by b.observation_id
)
select observation_id, o.dimension_key, m.rebuilt
from {{ ref('observations') }} o
full outer join members m using (observation_id)
where o.observation_id is null
   or o.dimension_key is distinct from coalesce(m.rebuilt, 'none')
   or m.links <> m.axes or m.matched <> m.links
