{{ config(severity = 'error', error_if = '>0') }}

/*
  Households by size reconcile within the table, across the hierarchy, and
  against a different NSO file.

  This is the one household partition whose base includes institutions, the
  way Indv01's `households` does, so its identities run like the age table's
  rather than the amenity tables':

  1. Within a place, the size bands sum to member 'all'.
  2. Districts sum to their province and provinces to Nepal, every member.
     (Districts do not sum from their local units in observations: the
     institutional households are inside the district rows and no local
     unit's. That identity is checked from staging, which keeps the
     institutional rows the observations drop.)
  3. Each district equals its local units plus its institutional row.
  4. The national total is the externally known 6,666,937 -- and NOT the
     6,660,841 private households, a confusion worth failing loudly on.
  5. Cross-file: in every local unit, member 'all' equals the census
     `households` count for private households; in every district it equals
     the count with institutions included. Indv01 is a different file in a
     different format counting the same households.
  6. All 753 local units are covered, each covered place with exactly
     10 members.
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
    where o.indicator_id = 'households_by_size'
),

partition_gaps as (
    select
        place_id,
        'members do not sum to all' as problem,
        sum(case when member_id <> 'all' then value_numeric end)
            - max(case when member_id = 'all' then value_numeric end) as difference
    from obs
    group by place_id
    having sum(case when member_id <> 'all' then value_numeric end)
        <> max(case when member_id = 'all' then value_numeric end)
        or max(case when member_id = 'all' then value_numeric end) is null
),

children as (
    select parent_place_id as place_id, member_id,
           sum(value_numeric) as child_total
    from obs
    where admin_level in (1, 2)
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
    where o.admin_level in (0, 1)
      and c.child_total is distinct from o.value_numeric
),

-- Staging still holds the institutional rows the observations drop.
staged as (
    select district_name, level, member_id, households
    from {{ ref('stg_nso__census_household_size') }}
    where level in ('district', 'local', 'institutional')
),

district_gaps as (
    select
        district_name as place_id,
        'district is not its local units plus institutions: ' || member_id
            as problem,
        sum(case when level <> 'district' then households end)
            - max(case when level = 'district' then households end) as difference
    from staged
    group by district_name, member_id
    having sum(case when level <> 'district' then households end)
        is distinct from max(case when level = 'district' then households end)
        or count(case when level = 'institutional' then 1 end) <> 1
),

national_gaps as (
    select
        cast(null as varchar) as place_id,
        'national households by size is ' || coalesce(max(value_numeric), 0)
            || ', expected 6,666,937' as problem,
        coalesce(max(value_numeric), 0) - 6666937 as difference
    from obs
    where admin_level = 0 and member_id = 'all'
    having max(value_numeric) is distinct from 6666937
),

census_households as (
    select o.place_id, d.member_id as residence, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('observation_dimensions') }} d
        on d.observation_id = o.observation_id
       and d.dimension_id = 'residence_type'
    where o.indicator_id = 'households'
      and d.member_id in ('household', 'all')
),

cross_file_gaps as (
    select
        o.place_id,
        'member all differs from the census households count' as problem,
        o.value_numeric - h.value_numeric as difference
    from obs o
    inner join census_households h
        on h.place_id = o.place_id
       and h.residence = case when o.admin_level = 3 then 'household' else 'all' end
    where o.admin_level in (2, 3)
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
        'place carries ' || count(*) || ' members, expected 10',
        count(*) - 10
    from obs
    group by place_id
    having count(*) <> 10
)

select * from partition_gaps
union all select * from hierarchy_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from cross_file_gaps
union all select * from coverage_gaps
union all select * from shape_gaps
