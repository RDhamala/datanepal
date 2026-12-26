{{ config(severity = 'error', error_if = '>0') }}

/*
  No spelling int_cehrd_flash_places matches on may stand for two places.

  It joins a Flash name to every list it knows (the spine, BIPAD and the hand
  fixes) on district, folded name and unit type. Two places sharing a key
  there would be dropped from the match rather than guessed between, and the
  totality test would name them; this says why.
*/

with names as (
    select s.parent_place_id as district_id, s.place_type,
           {{ nso_norm('s.name_en') }} as name_key, s.place_id
    from {{ ref('int_places') }} s
    where {{ place_is_current('s') }}
      and s.place_type in ('metropolitan', 'sub_metropolitan', 'municipality', 'rural_municipality')

    union

    select s.parent_place_id, s.place_type, {{ nso_norm('b.name_en') }}, s.place_id
    from {{ source('raw_bipad_incidents', 'municipalities') }} b
    inner join {{ ref('bipad_municipality_crosswalk') }} x on x.municipality_id = b.municipality_id
    inner join {{ ref('int_places') }} s
        on s.source_pcode = x.ocha_pcode and {{ place_is_current('s') }}
)

select district_id, place_type, name_key, count(distinct place_id) as places
from names
group by all
having count(distinct place_id) > 1
