/*
  Where NSO lists the census's own spelling of a local unit, the Nepali name
  published from NSO is the one under that spelling.

  NSO's aliases normalise to the same key in four cases while carrying
  different Devanagari names. Picking among them alphabetically published
  इच्छाकमाना for Ichchha Kamana, whose exact entry is इच्छाकामना, and gave
  Kaligandaki (Syangja) the name NSO lists for Kali Gandaki (Gulmi).
  Excluded spellings are left out: they publish no NSO name at all.
*/

with census as (
    select distinct
        s.place_id,
        c.raw_name
    from {{ source('raw_nso_census', 'census_population') }} c
    inner join {{ ref('stg_nso__census_places') }} s
        on  s.province_name = c.province_name
        and s.district_name = c.district_name
        and s.base_name     = c.base_name
        and s.level         = 'local'
    where c.raw_name is not null
      and c.raw_name not in (select name_en from {{ ref('nso_name_exclusions') }})
),

exact as (
    select c.place_id, n.name_ne
    from census c
    inner join {{ ref('stg_nso__local_unit_names') }} n on n.name_en = c.raw_name
)

select e.place_id, e.name_ne as exact_name, l.name_ne as published_name
from exact e
left join {{ ref('int_local_unit_names') }} l using (place_id)
where l.name_ne is distinct from e.name_ne
