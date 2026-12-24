{{ config(materialized = 'table') }}

/*
  NSO's agriculture census 2021/22 places, resolved to canonical place_ids by
  name, one row per row of the two tables.

  The extracts carry OCHA P-codes, but they were attached by hand when the
  tables were transcribed, so they are not a publisher's identifier. This
  resolves every row again from the names NSO printed, the way the population
  census match does (stg_nso__census_places), and
  assert_nsca_places_agree_with_pcodes fails the build unless both routes reach
  the same place for every row.

  Nepal and provinces match on name. A district matches on name, through
  nsca_district_names for the nine NSO spells its own way. A local government
  is only looked for inside its district, on (district, base name, unit type),
  where the type comes from the name's own suffix and must agree with the
  spine's. A name is known by its spine spelling, its spelling in NSO's 2021
  population census (already tied to the spine and tested total), or a row of
  nsca_name_fixes. Names are folded for case, spaces and punctuation only.
*/

with spine as (
    select place_id, place_type, parent_place_id, {{ nso_norm('name_en') }} as name_key
    from {{ ref('int_places') }}
    where {{ place_is_current() }}
      and place_type in ('country', 'province', 'district', 'metropolitan',
                         'sub_metropolitan', 'municipality', 'rural_municipality')
),

districts as (
    select s.place_id, s.name_key from spine s where s.place_type = 'district'
    union
    select s.place_id, {{ nso_norm('f.nsca_name') }}
    from {{ ref('nsca_district_names') }} f
    inner join spine s
        on s.place_type = 'district' and s.name_key = {{ nso_norm('f.spine_name') }}
),

local_names as (
    select place_id, parent_place_id as district_id, place_type, name_key
    from spine
    where place_type in ('metropolitan', 'sub_metropolitan', 'municipality', 'rural_municipality')

    union

    select s.place_id, s.parent_place_id, s.place_type, {{ nso_norm('c.base_name') }}
    from {{ ref('stg_nso__census_places') }} c
    inner join spine s on s.place_id = c.place_id
    where c.level = 'local'

    union

    select s.place_id, s.parent_place_id, s.place_type, {{ nso_norm('f.nsca_name') }}
    from {{ ref('nsca_name_fixes') }} f
    inner join spine d
        on d.place_type = 'district' and d.name_key = {{ nso_norm('f.district_name') }}
    inner join spine s
        on s.parent_place_id = d.place_id
       and s.name_key = {{ nso_norm('f.spine_name') }}
       and s.place_type = f.unit_type
),

-- A key two places share is dropped rather than guessed between.
local_keys as (
    select district_id, place_type, name_key, any_value(place_id) as place_id
    from local_names
    group by all
    having count(distinct place_id) = 1
),

-- Nepal, provinces ("Koshi Province") and districts, from table 1.
summary_resolved as (
    select source_table, ocha_pcode, area,
           any_value(place_id) as place_id, count(distinct place_id) as places
    from (
        select a.ocha_pcode, a.area, 'national report' as source_table, s.place_id
        from {{ ref('stg_nso_estimates__agriculture_2021_22') }} a
        inner join spine s
            on s.place_type in ('country', 'province')
           and s.name_key = {{ nso_norm("regexp_replace(a.area, ' Province$', '')") }}
        union all
        select a.ocha_pcode, a.area, 'national report', d.place_id
        from {{ ref('stg_nso_estimates__agriculture_2021_22') }} a
        inner join districts d on d.name_key = {{ nso_norm('a.area') }}
    )
    group by all
),

local_resolved as (
    select 'technical report' as source_table, l.ocha_pcode, l.area,
           any_value(k.place_id) as place_id, count(distinct k.place_id) as places
    from {{ ref('stg_nso_estimates__agriculture_local_2021_22') }} l
    inner join districts d on d.name_key = {{ nso_norm('l.district') }}
    inner join local_keys k
        on k.district_id = d.place_id
       and k.place_type = l.unit_type
       and k.name_key = {{ nso_norm('l.base_name') }}
    group by all
)

select source_table, ocha_pcode, area, place_id
from summary_resolved where places = 1
union all
select source_table, ocha_pcode, area, place_id
from local_resolved where places = 1
