{{ config(severity = 'error', error_if = '>0') }}

/*
  The housing partitions -- ownership, outer wall, roof, and a woman's
  ownership of the house or land -- reconcile exactly as the amenity partitions
  do, and for the same reasons.

  1. Within a place, the members sum to member 'all'. The connector checks
     this on the raw row; this checks it survived staging and the crosswalk.
  2. Each parent equals the sum of its children for every member.
  3. The national total is the externally known 6,660,841 private households
     for every one of the tables.
  4. In every local unit, private households equal the census `households`
     count exactly -- a different file in a different format counting the
     same dwellings.
*/

with obs as (
    select
        o.indicator_id,
        o.place_id,
        p.parent_place_id,
        p.admin_level,
        d.member_id,
        o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} d
        on d.observation_id = o.observation_id
    where o.indicator_id in (
        'households_by_house_ownership', 'households_by_wall_material',
        'households_by_roof_material', 'households_by_female_property'
    )
),

partition_gaps as (
    select
        indicator_id, place_id,
        'members do not sum to all' as problem,
        sum(case when member_id <> 'all' then value_numeric end)
            - max(case when member_id = 'all' then value_numeric end) as difference
    from obs
    group by indicator_id, place_id
    having sum(case when member_id <> 'all' then value_numeric end)
        <> max(case when member_id = 'all' then value_numeric end)
        or max(case when member_id = 'all' then value_numeric end) is null
),

children as (
    select indicator_id, parent_place_id as place_id, member_id,
           sum(value_numeric) as child_total
    from obs
    where admin_level > 0
    group by indicator_id, parent_place_id, member_id
),

hierarchy_gaps as (
    select
        o.indicator_id, o.place_id,
        'parent is not the sum of its children: ' || o.member_id as problem,
        c.child_total - o.value_numeric as difference
    from obs o
    left join children c
        on c.indicator_id = o.indicator_id
       and c.place_id = o.place_id
       and c.member_id = o.member_id
    where o.admin_level < 3
      and c.child_total is distinct from o.value_numeric
),

national_gaps as (
    select
        i.indicator_id, null as place_id,
        'national private households is not 6,660,841' as problem,
        coalesce(o.value_numeric, 0) - 6660841 as difference
    from (values
        ('households_by_house_ownership'), ('households_by_wall_material'),
        ('households_by_roof_material'), ('households_by_female_property')
    ) i(indicator_id)
    left join obs o
        on o.indicator_id = i.indicator_id
       and o.admin_level = 0
       and o.member_id = 'all'
    where o.value_numeric is distinct from 6660841
),

local_gaps as (
    select
        o.indicator_id, o.place_id,
        'private households differ from census households in a local unit',
        o.value_numeric - h.value_numeric
    from obs o
    inner join {{ ref('observations') }} h
        on h.place_id = o.place_id and h.indicator_id = 'households'
    inner join {{ ref('observation_dimensions') }} hd
        on hd.observation_id = h.observation_id
       and hd.dimension_id = 'residence_type' and hd.member_id = 'household'
    where o.admin_level = 3
      and o.member_id = 'all'
      and o.value_numeric <> h.value_numeric
)

select * from partition_gaps
union all select * from hierarchy_gaps
union all select * from national_gaps
union all select * from local_gaps
