{{ config(severity = 'error', error_if = '>0') }}

/*
  Census religion figures reconcile, and no small group is published alone.

  1. Within a place, the published members sum to 'all'. Combined groups carry
     no value, so this proves 'small_groups' accounts for exactly them.
  2. No named group is published at 1 to 9 people, and where any group is
     withheld at least two are, since one alone is the total minus the rest.
  3. Every place has all ten categories, published or withheld, and a combined
     figure exactly when something was withheld.
  4. Totals sum from districts to provinces to Nepal, and each district equals
     its local units plus its institutional row. The same check by category ran
     on NSO's own figures in the connector, before anything was combined.
     Here a parent's category can only be at least its children's published sum.
  5. The national figures are NSO's published ones, all ten.
  6. Every place's total equals the census population from Indv01, a different
     NSO file. Local units compare with their household population.
  7. Coverage: 1 country, 7 provinces, 77 districts, 753 local units.
*/

with obs as (
    select
        o.place_id, p.parent_place_id, p.admin_level, o.status, o.value_numeric,
        m.member_id
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id and m.dimension_id = 'religion'
    where o.indicator_id = 'population_by_religion'
),

per_place as (
    select
        place_id,
        any_value(parent_place_id)                                         as parent_place_id,
        any_value(admin_level)                                             as admin_level,
        max(value_numeric) filter (where member_id = 'all')                as total,
        sum(value_numeric) filter (where member_id <> 'all')               as parts,
        count(*) filter (where member_id not in ('all', 'small_groups'))   as named,
        count(*) filter (where status = 'suppressed')                      as withheld,
        count(*) filter (where member_id = 'small_groups')                 as combined,
        count(*) filter (
            where member_id not in ('all', 'small_groups')
              and value_numeric between 1 and 9
        )                                                                  as exposed
    from obs
    group by place_id
),

place_gaps as (
    select
        place_id,
        case
            when total is null or parts is distinct from total then 'members do not sum to all'
            when exposed > 0 then 'a group of under ten people is published alone'
            when withheld = 1 then 'one group withheld alone can be worked out'
            when named <> 10 then 'not all ten categories are present'
            else 'combined figure does not match what was withheld'
        end as problem
    from per_place
    where total is null
       or parts is distinct from total
       or exposed > 0
       or withheld = 1
       or named <> 10
       or combined <> (case when withheld > 0 then 1 else 0 end)
),

children as (
    select parent_place_id as place_id, sum(total) as child_total
    from per_place
    where admin_level in (1, 2)
    group by parent_place_id
),

hierarchy_gaps as (
    select p.place_id, 'total is not the sum of the level below' as problem
    from per_place p
    left join children c using (place_id)
    where p.admin_level in (0, 1) and c.child_total is distinct from p.total
),

category_gaps as (
    select parent.place_id, 'less than its children publish: ' || parent.member_id
    from obs parent
    inner join obs child
        on child.parent_place_id = parent.place_id and child.member_id = parent.member_id
    where parent.member_id not in ('all', 'small_groups') and parent.status = 'actual'
    group by parent.place_id, parent.member_id, parent.value_numeric
    having sum(child.value_numeric) > parent.value_numeric
),

district_gaps as (
    select district_name, 'district is not its local units plus institutions'
    from {{ ref('stg_nso__census_religion') }}
    where level in ('district', 'local', 'institutional') and member_id = 'all'
    group by district_name
    having sum(persons) filter (where level <> 'district')
        is distinct from sum(persons) filter (where level = 'district')
        or count(*) filter (where level = 'institutional') <> 1
),

expected(member_id, value) as (
    values
        ('all', 29164578), ('hindu', 23677744), ('bouddha', 2393549),
        ('islam', 1483066), ('kirat', 924204), ('christian', 512313),
        ('prakriti', 102048), ('bon', 67223), ('jain', 2398),
        ('bahai', 537), ('sikha', 1496)
),

national_gaps as (
    select e.member_id, 'national figure is not NSO''s ' || e.value
    from expected e
    left join obs n on n.member_id = e.member_id and n.admin_level = 0
    where n.value_numeric is distinct from e.value
),

census_population as (
    select o.place_id, o.value_numeric
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    where o.indicator_id = 'population'
      and o.dataset_id = 'nso-nphc-2021'
      and o.dimension_key = case
          when p.admin_level = 3 then 'residence_type=household|sex=all'
          else 'residence_type=all|sex=all'
      end
),

population_gaps as (
    select r.place_id, 'total differs from the census population'
    from per_place r
    left join census_population c using (place_id)
    where c.value_numeric is distinct from r.total
),

coverage_gaps as (
    select 'level ' || e.admin_level, 'places with religion figures: ' || count(r.place_id)
    from (values (0, 1), (1, 7), (2, 77), (3, 753)) e(admin_level, places)
    left join per_place r on r.admin_level = e.admin_level
    group by e.admin_level, e.places
    having count(r.place_id) <> e.places
)

select * from place_gaps
union all select * from hierarchy_gaps
union all select * from category_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from population_gaps
union all select * from coverage_gaps
