{{ config(materialized = 'table') }}

/*
  External identifiers for canonical places.

  This is the crosswalk layer. A source that keys on its own codes joins the
  geography here rather than by name matching -- the only reliable approach,
  because Nepali romanisation is not standardised and the same place appears as
  Phaktanlung, Phaktanglung, and variants across sources.

  Uniqueness is per (id_system, id_value), never global: an OCHA P-code and a
  Wikidata QID cannot collide, but two systems may both use the string '3'.

  Registering a source's identifiers here once is what lets a new connector stay
  ignorant of DataNepal's internal ids.
*/

with places as (
    select place_id, place_type, source_pcode, is_historical
    from {{ ref('int_places') }}
),

ocha as (
    select
        place_id,
        'ocha_pcode'          as id_system,
        source_pcode          as id_value,
        'cod-ab-npl'          as dataset_id,
        true                  as is_authoritative
    from places
    where source_pcode is not null
      and place_type <> 'country'
),

wikidata as (
    -- Local units and districts come from two crosswalks, and both record the
    -- item each name was taken from. That is the point of keeping the QID: a
    -- name sourced from a community-maintained project has to stay
    -- re-checkable, and "which item said this" is the only way to check it.
    select
        p.place_id,
        'wikidata_qid'        as id_system,
        n.wikidata_qid        as id_value,
        'wikidata-np-places'  as dataset_id,
        false                 as is_authoritative
    from {{ ref('int_place_names_raw') }} n
    inner join places p on n.source_pcode = p.source_pcode
    where n.wikidata_qid is not null

    union all

    select
        p.place_id,
        'wikidata_qid'        as id_system,
        d.wikidata_qid        as id_value,
        'wikidata-np-places'  as dataset_id,
        false                 as is_authoritative
    from {{ ref('int_district_names') }} d
    inner join places p on d.source_pcode = p.source_pcode
    where d.wikidata_qid is not null
),

iso_subdivision as (
    -- ISO 3166-2 codes for provinces, from the hand-verified seed.
    select
        p.place_id,
        'iso_3166_2'          as id_system,
        s.province_code       as id_value,
        'datanepal-internal'  as dataset_id,
        false                 as is_authoritative
    from places p
    inner join {{ ref('np_provinces') }} s
        on cast(substr(p.source_pcode, 3, 2) as integer) = s.province_id
    where p.place_type = 'province'
),

iso_country as (
    -- The World Bank and most international sources key on ISO country codes,
    -- not P-codes. Registering this is what lets a national source join without
    -- knowing anything about DataNepal internals.
    select
        place_id,
        'iso_3166_1_alpha2'   as id_system,
        'NP'                  as id_value,
        'datanepal-internal'  as dataset_id,
        true                  as is_authoritative
    from places
    where place_type = 'country'
),

country_pcode as (
    select
        place_id,
        'ocha_pcode'          as id_system,
        'NP'                  as id_value,
        'cod-ab-npl'          as dataset_id,
        true                  as is_authoritative
    from places
    where place_type = 'country'
),

historical as (
    -- Places that no longer exist have no P-code, so they need a namespace of
    -- their own to be referenceable at all. `place_successions` resolves both
    -- of its endpoints through this table, which is what lets one succession
    -- row point from a historical place to a current one without either side
    -- knowing which is which.
    select
        p.place_id,
        'datanepal_historical' as id_system,
        h.historical_id        as id_value,
        'datanepal-internal'   as dataset_id,
        true                   as is_authoritative
    from {{ ref('historical_places') }} h
    inner join places p
        on p.place_id = {{ derive_place_id('h.place_type', 'h.historical_id') }}
),

ecn as (
    -- ECN's own keys, so an ECN file can be joined without knowing DataNepal
    -- internals: its district ids through the committed crosswalk, and its
    -- constituencies as "{ecn district id}-{number}", the form its file names
    -- use (HOR-27-1.json).
    select
        p.place_id,
        'ecn_district'                    as id_system,
        cast(x.ecn_district_id as varchar) as id_value,
        'ecn-hor-2026'                    as dataset_id,
        false                             as is_authoritative
    from {{ ref('ecn_district_crosswalk') }} x
    inner join places p on p.source_pcode = x.ocha_pcode

    union all

    select
        p.place_id,
        'ecn_constituency'                as id_system,
        x.ecn_district_id || '-' || c.constituency_no as id_value,
        'ecn-hor-2026'                    as dataset_id,
        true                              as is_authoritative
    from (
        select distinct ecn_district_id, constituency_no
        from {{ ref('stg_ecn__hor_2026_constituencies') }}
    ) c
    inner join {{ ref('ecn_district_crosswalk') }} x using (ecn_district_id)
    inner join places p
        on p.place_id = {{ derive_place_id("'electoral_constituency'", "x.ocha_pcode || ':hor-fptp:' || c.constituency_no") }}
),

mof as (
    -- The Ministry of Finance's eight-digit local-government code, the key its
    -- fiscal-transfer tables use. Through the committed crosswalk, never by
    -- name: MoF's PDFs render names in a legacy font that garbles them.
    select
        p.place_id,
        'mof_budget_code'                 as id_system,
        x.budget_code                     as id_value,
        'mof-intergovernmental-transfers' as dataset_id,
        false                             as is_authoritative
    from {{ ref('mof_budget_code_crosswalk') }} x
    inner join places p on p.source_pcode = x.ocha_pcode
),

wfp as (
    -- WFP's market ids, which its price file and its global market list share.
    select
        p.place_id,
        'wfp_market'                       as id_system,
        cast(x.wfp_market_id as varchar)   as id_value,
        'wfp-food-prices'                  as dataset_id,
        true                               as is_authoritative
    from {{ ref('wfp_market_crosswalk') }} x
    inner join places p
        on p.place_id = {{ derive_place_id("'market'", "'wfp:market:' || x.wfp_market_id") }}
),

unioned as (
    select * from ocha
    union all select * from ecn
    union all select * from mof
    union all select * from wfp
    union all select * from wikidata
    union all select * from iso_subdivision
    union all select * from iso_country
    union all select * from country_pcode
    union all select * from historical
)

select
    place_id,
    id_system,
    id_value,
    dataset_id,
    is_authoritative,
    cast(null as date) as valid_from,
    cast(null as date) as valid_to
from unioned
