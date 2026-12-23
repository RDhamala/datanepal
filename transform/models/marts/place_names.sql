{{ config(materialized = 'table') }}

/*
  Every spelling of every place, by the source that uses it.

  Sources do not agree on how to write a place. The census writes
  "Nawalparasi (East)" where COD-AB writes "Nawalparasi East". ECN writes
  मोरङ्ग and Wikidata मोरङ जिल्ला; after the "district" suffix, 17 of 77
  districts are spelled differently in Devanagari by those two alone. None of
  that breaks a join today -- each source reaches place_id through a P-code, a
  QID, a tested crosswalk, or the census's exact match on (district, name,
  type) -- but until now each spelling lived only inside the join that used
  it. This table records them in one place, so the mapping can be read and
  checked, and so the next source that only offers names can join on an
  exact, reviewed alias instead of growing its own normaliser.

  One row per (place, language, spelling, source). name_kind:

  - display: the name the platform shows. Exactly one per language per place,
    and the same value as places.name_en / places.name_ne.
  - source:  the string a source itself uses for the place, exactly as that
    source writes it, which may equal the display name.

  Nothing here is generated. A spelling no source uses is not added, and
  nothing is romanised: a place with no Nepali display name has none here
  either. That rule is what makes this usable as a join target -- every row is
  a string a real source printed.

  Wards are left out for that reason. No source prints a ward's name, only its
  local unit's name and a number, and `places` composes one from those.
*/

with places as (
    select place_id, place_type, parent_place_id, name_en, name_ne, dataset_id
    from {{ ref('places') }}
    where place_type <> 'ward'
),

-- Which spelling to display is DataNepal's choice, so display rows are
-- attributed to datanepal-internal. Who printed that string first is in the
-- source rows beside it: attributing the display row to the place's dataset
-- credited COD-AB with Nepali names it does not publish.
display as (
    select place_id, 'en' as lang, name_en as name, 'display' as name_kind,
           'datanepal-internal' as dataset_id
    from places
    where name_en is not null
    union all
    select place_id, 'ne', name_ne, 'display', 'datanepal-internal'
    from places
    where name_ne is not null
),

-- COD-AB's own English names, as a source row like any other. Constituency
-- and historical names are composed or seeded here, not printed by COD-AB.
cod_english as (
    select place_id, 'en' as lang, name_en as name, 'source' as name_kind,
           'cod-ab-npl' as dataset_id
    from places
    where dataset_id = 'cod-ab-npl' and name_en is not null
),

-- The census's own English strings. NSO's local-unit base names omit the type
-- word ("Dharmadevi", not "Dharmadevi Municipality"), and are kept that way:
-- the type is a separate column in NSO's tables and in ours.
nso_english as (
    select distinct
        place_id,
        'en' as lang,
        case level
            when 'local'    then base_name
            when 'district' then district_name
            when 'province' then province_name
        end  as name,
        'source' as name_kind,
        'nso-nphc-2021' as dataset_id
    from {{ ref('stg_nso__census_places') }}
    where level in ('local', 'district', 'province')
),

nso_nepali as (
    select place_id, 'ne' as lang, name_ne as name, 'source' as name_kind,
           'nso-nphc-2021' as dataset_id
    from {{ ref('int_local_unit_names') }}
    where name_source = 'nso' and name_ne is not null
),

-- Wikidata labels, reached through the QID already in place_identifiers.
wikidata as (
    select i.place_id, l.lang, l.name, 'source' as name_kind,
           'wikidata-np-places' as dataset_id
    from {{ ref('int_place_identifiers') }} i
    inner join (
        select qid, 'en' as lang, name_en as name from {{ ref('stg_wikidata__place_names') }}
        union all
        select qid, 'ne', name_ne from {{ ref('stg_wikidata__place_names') }}
        union all
        select qid, 'en', name_en from {{ ref('stg_wikidata__district_names') }}
        union all
        select qid, 'ne', name_ne from {{ ref('stg_wikidata__district_names') }}
    ) l on l.qid = i.id_value
    where i.id_system = 'wikidata_qid' and l.name is not null
),

-- ECN's district names, through the spatial crosswalk.
ecn as (
    select p.place_id, 'ne' as lang, e.name_ne as name, 'source' as name_kind,
           'ecn-hor-2026' as dataset_id
    from {{ ref('stg_ecn__districts') }} e
    inner join {{ ref('ecn_district_crosswalk') }} x using (ecn_district_id)
    inner join {{ ref('int_place_identifiers') }} i
        on i.id_system = 'ocha_pcode' and i.id_value = x.ocha_pcode
    inner join places p on p.place_id = i.place_id
),

-- WFP's market names, which are also what the platform displays.
wfp as (
    select place_id, 'en' as lang, name_en as name, 'source' as name_kind,
           'wfp-food-prices' as dataset_id
    from places
    where place_type = 'market'
),

unioned as (
    select * from display
    union all select * from cod_english
    union all select * from nso_english
    union all select * from nso_nepali
    union all select * from wikidata
    union all select * from ecn
    union all select * from wfp
),

cleaned as (
    select place_id, lang, {{ clean_name('name') }} as name, name_kind, dataset_id
    from unioned
)

/*
  match_key folds a spelling to the form other sources' spellings of the same
  name fold to -- मोरङ जिल्ला and मोरङ्ग both become मोरंग. It is for lookup,
  never display, and identifies a name within a place type (and a district,
  for local units and protected areas), not a place on its own. The rules are
  in macros/names.sql; assert_name_keys_agree_with_ecn_crosswalk checks them
  against the geometric district mapping.
*/
select distinct
    c.place_id,
    p.place_type,
    p.parent_place_id,
    c.lang,
    c.name,
    {{ name_match_key('c.name', 'c.lang') }} as match_key,
    c.name_kind,
    c.dataset_id
from cleaned c
inner join places p using (place_id)
where c.name is not null
-- A fixed order, so an export that changes nothing produces no diff in the
-- committed publish/dist. Without it every build reshuffled all 4,605 rows.
order by p.place_type, c.place_id, c.lang, c.name_kind, c.dataset_id, c.name
