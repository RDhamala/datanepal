{{ config(materialized = 'table') }}

/*
  The 6,743 wards the 2021 census enumerated, each tied to its local unit.
  See docs/adr/0015.

  A ward has no published national code. OCHA's P-codes stop at the local unit
  and NSO's ward tables identify a ward by its unit's name and a number, so the
  code here is composed: the local unit's P-code and the ward number, as
  "NP0327101:ward:5". It is registered in place_identifiers as
  `datanepal_ward`, never presented as an official code.

  The local unit is resolved through stg_nso__census_places, the census
  crosswalk that already exists, by exact equality on NSO's own district, name
  and type. NSO spells all 753 units the same way in both sets of files; the
  one heading that names a unit differently is in nso_ward_name_fixes.

  Built downstream of int_places rather than inside it because that crosswalk
  reads int_places. The `places` mart unions the two.
*/

with areas as (
    select district_name, base_name, unit_type, ward_no
    from {{ ref('stg_nso__ward_population') }}
),

resolved as (
    select
        a.*,
        c.place_id     as parent_place_id,
        u.source_pcode as parent_pcode,
        u.source_pcode || ':ward:' || a.ward_no as ward_code
    from areas a
    left join {{ ref('nso_ward_name_fixes') }} f
        on f.district_name = a.district_name
       and f.ward_table_name = a.base_name
    inner join {{ ref('stg_nso__census_places') }} c
        on c.level = 'local'
       and c.district_name = a.district_name
       and c.base_name = coalesce(f.census_name, a.base_name)
       and c.unit_type = a.unit_type
    inner join {{ ref('int_places') }} u on u.place_id = c.place_id
)

select
    coalesce(o.place_id, {{ derive_place_id("'ward'", 'r.ward_code') }}) as place_id,
    r.ward_code,
    r.ward_no,
    r.parent_place_id,
    r.parent_pcode,
    -- NSO's own area key, which every ward table shares.
    r.district_name,
    r.base_name,
    r.unit_type
from resolved r
left join {{ ref('place_id_overrides') }} o
    on o.id_system = 'datanepal_ward' and o.id_value = r.ward_code
