{{ config(severity = 'error', error_if = '>0') }}

/*
  The facilities table is multi-response, so the partition identity every other
  household table answers to -- members sum to 'all' -- is wrong here by
  design: a household owning a radio and a television is under both. What this
  table owes instead:

  1. 'none' + 'at_least_one' = 'all' in every place: the one disjoint split
     the table carries.
  2. No facility exceeds 'at_least_one', which it is a subset of.
  3. Each parent equals the sum of its children for every member -- each
     member is a count of households, additive across places even though the
     members overlap each other.
  4. The national figures are NSO's published ones: 6,660,841 private
     households, of which 258,540 own none of the listed facilities and
     6,402,301 at least one.
  5. In every local unit, member 'all' equals the census `households` count.
  6. All 753 local units are covered, each place with exactly 17 members.
*/

with obs as (
    select
        o.place_id,
        p.parent_place_id,
        p.admin_level,
        d.member_id,
        o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} d
        on d.observation_id = o.observation_id
    where o.indicator_id = 'households_by_facility'
),

split_gaps as (
    select
        place_id,
        'none + at_least_one is not all' as problem,
        sum(case when member_id in ('none', 'at_least_one') then value_numeric end)
            - max(case when member_id = 'all' then value_numeric end) as difference
    from obs
    group by place_id
    having sum(case when member_id in ('none', 'at_least_one') then value_numeric end)
        is distinct from max(case when member_id = 'all' then value_numeric end)
),

subset_gaps as (
    select
        o.place_id,
        'facility exceeds the at-least-one count: ' || o.member_id as problem,
        o.value_numeric - a.value_numeric as difference
    from obs o
    inner join obs a
        on a.place_id = o.place_id and a.member_id = 'at_least_one'
    where o.member_id not in ('all', 'none', 'at_least_one')
      and o.value_numeric > a.value_numeric
),

children as (
    select parent_place_id as place_id, member_id,
           sum(value_numeric) as child_total
    from obs
    where admin_level > 0
    group by parent_place_id, member_id
),

hierarchy_gaps as (
    select
        o.place_id,
        'parent is not the sum of its children: ' || o.member_id as problem,
        c.child_total - o.value_numeric as difference
    from obs o
    left join children c
        on c.place_id = o.place_id and c.member_id = o.member_id
    where o.admin_level < 3
      and c.child_total is distinct from o.value_numeric
),

national as (
    select member_id, max(value_numeric) as value
    from obs
    where admin_level = 0
    group by member_id
),

expected(member_id, value) as (
    values ('all', 6660841.0), ('none', 258540.0), ('at_least_one', 6402301.0)
),

national_gaps as (
    select
        cast(null as varchar) as place_id,
        'national ' || e.member_id || ' is ' || coalesce(n.value, 0)
            || ', NSO publishes ' || e.value as problem,
        coalesce(n.value, 0) - e.value as difference
    from expected e
    left join national n using (member_id)
    where n.value is distinct from e.value
),

local_gaps as (
    select
        o.place_id,
        'member all differs from census households in a local unit' as problem,
        o.value_numeric - h.value_numeric as difference
    from obs o
    inner join {{ ref('observations') }} h
        on h.place_id = o.place_id and h.indicator_id = 'households'
    inner join {{ ref('observation_dimensions') }} hd
        on hd.observation_id = h.observation_id
       and hd.dimension_id = 'residence_type' and hd.member_id = 'household'
    where o.admin_level = 3
      and o.member_id = 'all'
      and o.value_numeric <> h.value_numeric
),

coverage_gaps as (
    select
        cast(null as varchar),
        'local units covered: ' || count(distinct place_id) || ' of 753',
        count(distinct place_id) - 753
    from obs
    where admin_level = 3
    having count(distinct place_id) <> 753
),

shape_gaps as (
    select
        place_id,
        'place carries ' || count(*) || ' members, expected 17',
        count(*) - 17
    from obs
    group by place_id
    having count(*) <> 17
)

select * from split_gaps
union all select * from subset_gaps
union all select * from hierarchy_gaps
union all select * from national_gaps
union all select * from local_gaps
union all select * from coverage_gaps
union all select * from shape_gaps
