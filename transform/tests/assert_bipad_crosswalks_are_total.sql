/*
  Every BIPAD local unit and district maps to one current place and back, and a
  local unit maps inside the district BIPAD files it under, with BIPAD's own
  unit type. Uniqueness is tested on the seeds.
*/
with local as (
    select m.municipality_id, m.type, x.ocha_pcode, dx.ocha_pcode as district_pcode
    from {{ source('raw_bipad_incidents', 'municipalities') }} m
    left join {{ ref('bipad_municipality_crosswalk') }} x using (municipality_id)
    left join {{ ref('bipad_district_crosswalk') }} dx using (district_id)
    where m.type in
        ('Metropolitan City', 'Submetropolitan City', 'Municipality', 'Rural Municipality')
),

spine as (
    select id_value as ocha_pcode
    from {{ ref('int_place_identifiers') }}
    where id_system = 'ocha_pcode'
)

select 'BIPAD lists ' || count(*) || ' local units' as problem from local having count(*) <> 753

union all
select 'unmapped or misplaced local unit ' || municipality_id
from local
where ocha_pcode is null
   or left(ocha_pcode, 6) is distinct from district_pcode
   or ocha_pcode not in (select ocha_pcode from spine)
   -- The P-code's seventh character is the unit type.
   or substr(ocha_pcode, 7, 1) <> case type
        when 'Metropolitan City' then '1' when 'Submetropolitan City' then '2'
        when 'Municipality' then '3' else '4' end

union all
select 'unmapped district ' || district_id
from {{ source('raw_bipad_incidents', 'districts') }} d
left join {{ ref('bipad_district_crosswalk') }} dx using (district_id)
where dx.ocha_pcode is null
