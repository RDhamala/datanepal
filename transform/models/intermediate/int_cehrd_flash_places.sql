{{ config(materialized = 'table') }}

/*
  CEHRD's Flash I place names to canonical place_ids.

  The annexes carry no codes, only CEHRD's English names, so this is a name
  match, and it is built the way the census match is (stg_nso__census_places):
  it fails loudly rather than matching approximately.

  The key is (district, base name, unit type). The type comes from the name's
  own suffix and must agree with the spine's place_type. A local government is
  only ever looked for inside the district its row names.

  CEHRD's romanisation is its own, and about 180 of 753 names differ from the
  spine's. Two things bridge them, and nothing else does:

  - BIPAD's list of the 753, which spells as CEHRD mostly does and which
    bipad_municipality_crosswalk already ties to P-codes, 1:1 and tested.
    Compared on the same key, exactly. It settles about 670 spellings.
  - cehrd_flash_name_fixes, 56 rows written by hand, each with its reason.

  Names are folded for case, spaces and punctuation only (nso_norm). There is
  no edit distance and no phonetic matching. assert_cehrd_flash_places_are_total
  fails the build if any area resolves to nothing, and
  assert_cehrd_flash_names_are_unambiguous if any key could mean two places.
*/

with areas as (
    select distinct row_level, province_name, district_name, base_name, unit_type
    from {{ ref('stg_cehrd__flash_figures') }}
),

area_fixes as (
    select place_type, {{ nso_norm('flash_name') }} as flash_key, {{ nso_norm('spine_name') }} as spine_key
    from {{ ref('cehrd_flash_area_names') }}
),

spine as (
    select place_id, place_type, parent_place_id, source_pcode, {{ nso_norm('name_en') }} as name_key
    from {{ ref('int_places') }}
    where {{ place_is_current() }}
      and place_type in ('country', 'province', 'district', 'metropolitan',
                         'sub_metropolitan', 'municipality', 'rural_municipality')
),

districts as (
    select place_id, name_key from spine where place_type = 'district'
),

-- Every spelling a local government is known by here, keyed by its district.
local_names as (
    select place_id, parent_place_id as district_id, place_type, name_key, 'spine' as via
    from spine
    where place_type in ('metropolitan', 'sub_metropolitan', 'municipality', 'rural_municipality')

    union

    select s.place_id, s.parent_place_id, s.place_type, {{ nso_norm('b.name_en') }}, 'bipad'
    from {{ source('raw_bipad_incidents', 'municipalities') }} b
    inner join {{ ref('bipad_municipality_crosswalk') }} x
        on x.municipality_id = b.municipality_id
    inner join spine s on s.source_pcode = x.ocha_pcode

    union

    select s.place_id, s.parent_place_id, s.place_type, {{ nso_norm('f.flash_name') }}, 'fix'
    from {{ ref('cehrd_flash_name_fixes') }} f
    inner join districts d on d.name_key = {{ nso_norm('f.district_name') }}
    inner join spine s
        on s.parent_place_id = d.place_id
       and s.name_key = {{ nso_norm('f.spine_name') }}
       and s.place_type = f.unit_type
),

-- One row per key, whichever lists spell it that way.
local_keys as (
    select district_id, place_type, name_key, any_value(place_id) as place_id,
           count(distinct place_id) as places
    from local_names
    group by all
),

resolved as (
    select a.*, s.place_id
    from areas a
    inner join spine s on s.place_type = 'country' and s.name_key = {{ nso_norm('a.province_name') }}
    where a.row_level = 'country'

    union all

    select a.*, s.place_id
    from areas a
    left join area_fixes f
        on f.place_type = 'province' and f.flash_key = {{ nso_norm('a.province_name') }}
    inner join spine s
        on s.place_type = 'province'
       and s.name_key = coalesce(f.spine_key, {{ nso_norm('a.province_name') }})
    where a.row_level = 'province'

    union all

    select a.*, d.place_id
    from areas a
    left join area_fixes f
        on f.place_type = 'district' and f.flash_key = {{ nso_norm('a.district_name') }}
    inner join districts d on d.name_key = coalesce(f.spine_key, {{ nso_norm('a.district_name') }})
    where a.row_level = 'district'

    union all

    select a.*, k.place_id
    from areas a
    left join area_fixes f
        on f.place_type = 'district' and f.flash_key = {{ nso_norm('a.district_name') }}
    inner join districts d on d.name_key = coalesce(f.spine_key, {{ nso_norm('a.district_name') }})
    inner join local_keys k
        on k.district_id = d.place_id
       and k.place_type = a.unit_type
       and k.name_key = {{ nso_norm('a.base_name') }}
       and k.places = 1
    where a.row_level = 'local'
)

select row_level, province_name, district_name, base_name, unit_type, place_id
from resolved
