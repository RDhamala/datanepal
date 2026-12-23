{{ config(severity = 'error', error_if = '>0') }}

/*
  Census mother tongue and caste/ethnicity figures reconcile.

  1. Within a place and sex, members sum to 'all', and women plus men are the
     total for every group. A group whose name failed to resolve
     to a member would leave a gap of exactly its own count.
  2. No named group is under ten people. That is NSO's floor, and a smaller one
     means NSO changed what it withholds.
  3. Totals sum from districts to provinces to Nepal, and each district equals
     its local units plus its institutional row.
  4. A parent's figure for a group is at least the sum its children publish.
     It can be more, where children counted the group in 'other'. The connector
     bounds the gap at nine people per child that omits it.
  5. National figures are NSO's published ones: the total and the largest groups,
     which two swapped columns or a shifted label would break.
  6. Every place's total equals the census population from Indv01, a different
     NSO file. Local units compare with their household population.
  7. Coverage: 1 country, 7 provinces, 77 districts and 753 local units each,
     and every category NSO lists for Nepal.
*/

with cells as (
    select
        o.indicator_id, o.place_id, p.parent_place_id, p.admin_level,
        o.value_numeric, m.member_id, s.member_id as sex
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id
    inner join {{ ref('observation_dimensions') }} m
        on m.observation_id = o.observation_id
       and m.dimension_id in ('mother_tongue', 'caste_ethnicity')
    inner join {{ ref('observation_dimensions') }} s
        on s.observation_id = o.observation_id and s.dimension_id = 'sex'
    where o.indicator_id in ('population_by_mother_tongue', 'population_by_caste_ethnicity')
),

obs as (
    select * from cells where sex = 'all'
),

sex_gaps as (
    select indicator_id, place_id, 'women and men are not the total: ' || member_id
    from cells
    group by indicator_id, place_id, member_id
    having sum(value_numeric) filter (where sex <> 'all')
        is distinct from sum(value_numeric) filter (where sex = 'all')
        or count(*) <> 3
    union all
    select indicator_id, place_id, 'members do not sum to all: ' || sex
    from cells
    group by indicator_id, place_id, sex
    having sum(value_numeric) filter (where member_id <> 'all')
        is distinct from sum(value_numeric) filter (where member_id = 'all')
),

per_place as (
    select
        indicator_id, place_id,
        any_value(parent_place_id)                              as parent_place_id,
        any_value(admin_level)                                  as admin_level,
        max(value_numeric) filter (where member_id = 'all')     as total,
        sum(value_numeric) filter (where member_id <> 'all')    as parts,
        min(value_numeric) filter (where member_id <> 'other')  as smallest,
        count(*) filter (where member_id <> 'all')              as members
    from obs
    group by indicator_id, place_id
),

place_gaps as (
    select
        indicator_id, place_id,
        case when parts is distinct from total then 'members do not sum to all'
             else 'a named group is under ten people' end as problem
    from per_place
    where total is null or parts is distinct from total or smallest < 10
),

children as (
    select indicator_id, parent_place_id as place_id, sum(total) as child_total
    from per_place
    where admin_level in (1, 2)
    group by indicator_id, parent_place_id
),

hierarchy_gaps as (
    select p.indicator_id, p.place_id, 'total is not the sum of the level below'
    from per_place p
    left join children c using (indicator_id, place_id)
    where p.admin_level in (0, 1) and c.child_total is distinct from p.total
),

category_gaps as (
    select child.indicator_id, child.parent_place_id,
           'less than its children publish: ' || child.member_id
    from obs child
    left join obs parent
        on parent.indicator_id = child.indicator_id
       and parent.place_id = child.parent_place_id
       and parent.member_id = child.member_id
    where child.admin_level > 0 and child.member_id not in ('all', 'other')
    group by child.indicator_id, child.parent_place_id, child.member_id, parent.value_numeric
    having sum(child.value_numeric) > coalesce(parent.value_numeric, 0)
),

district_gaps as (
    select dimension_id, district_name, 'district is not its local units plus institutions'
    from {{ ref('stg_nso__census_population_groups') }}
    where level in ('district', 'local', 'institutional') and group_name = 'all' and sex = 'all'
    group by dimension_id, district_name
    having sum(persons) filter (where level <> 'district')
        is distinct from sum(persons) filter (where level = 'district')
        or count(*) filter (where level = 'institutional') <> 1
),

expected(indicator_id, member_id, value) as (
    values
        ('population_by_mother_tongue', 'all', 29164578),
        ('population_by_mother_tongue', 'nepali', 13084457),
        ('population_by_mother_tongue', 'maithili', 3222389),
        ('population_by_mother_tongue', 'bhojpuri', 1820795),
        ('population_by_mother_tongue', 'other', 4201),
        ('population_by_mother_tongue', 'not_stated', 346),
        ('population_by_caste_ethnicity', 'all', 29164578),
        ('population_by_caste_ethnicity', 'kshetri', 4796995),
        ('population_by_caste_ethnicity', 'brahman_hill', 3292373),
        ('population_by_caste_ethnicity', 'magar', 2013498),
        ('population_by_caste_ethnicity', 'foreigner', 137407),
        ('population_by_caste_ethnicity', 'other', 5888),
        ('population_by_caste_ethnicity', 'not_stated', 4436)
),

national_gaps as (
    select e.indicator_id, null, 'national ' || e.member_id || ' is not ' || e.value
    from expected e
    left join obs o
        on o.indicator_id = e.indicator_id and o.member_id = e.member_id and o.admin_level = 0
    where o.value_numeric is distinct from e.value
),

census_population as (
    select
        o.place_id,
        max(o.value_numeric) filter (where o.dimension_key = 'residence_type=household|sex=all')
            as household,
        max(o.value_numeric) filter (where o.dimension_key = 'residence_type=all|sex=all')
            as everyone
    from {{ ref('observations') }} o
    where o.indicator_id = 'population' and o.dataset_id = 'nso-nphc-2021'
    group by o.place_id
),

population_gaps as (
    select p.indicator_id, p.place_id, 'total differs from the census population'
    from per_place p
    left join census_population c using (place_id)
    where p.total is distinct from
          case when p.admin_level = 3 then c.household else c.everyone end
),

coverage_gaps as (
    select i.indicator_id, null,
           'level ' || l.admin_level || ' has ' || count(p.place_id) || ' places, not ' || l.places
    from (values ('population_by_mother_tongue'), ('population_by_caste_ethnicity')) i(indicator_id)
    cross join (values (0, 1), (1, 7), (2, 77), (3, 753)) l(admin_level, places)
    left join per_place p on p.indicator_id = i.indicator_id and p.admin_level = l.admin_level
    group by i.indicator_id, l.admin_level, l.places
    having count(p.place_id) <> l.places
),

vocabulary_gaps as (
    select p.indicator_id, null, 'Nepal lists ' || p.members || ' categories, not ' || v.members
    from per_place p
    inner join (values ('population_by_mother_tongue', 126), ('population_by_caste_ethnicity', 145))
        v(indicator_id, members) using (indicator_id)
    where p.admin_level = 0 and p.members <> v.members
)

select * from place_gaps
union all select * from sex_gaps
union all select * from hierarchy_gaps
union all select * from category_gaps
union all select * from district_gaps
union all select * from national_gaps
union all select * from population_gaps
union all select * from coverage_gaps
union all select * from vocabulary_gaps
