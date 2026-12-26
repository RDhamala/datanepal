/*
  NSO's National Sample Census of Agriculture 2021/22. Every figure is a
  sample estimate, dated to the fieldwork window, 19 April to 2 June 2022
  (national report, section 1.8): holdings and land were recorded as of the
  day of enumeration.

  Holdings, parcels, and land by wet and dry for Nepal, provinces and
  districts come from the national report's table 1; land for the 753 local
  governments from the technical report's M2, a separate table whose local
  figures sum to their district within rounding. Places come from the name
  match in int_nsca_places, which a test holds to the extract's P-codes.
*/

with summary as (
    select n.place_id, s.*
    from {{ ref('stg_nso_estimates__agriculture_2021_22') }} s
    inner join {{ ref('int_nsca_places') }} n
        on n.source_table = 'national report' and n.ocha_pcode = s.ocha_pcode
),

local_ as (
    select n.place_id, l.area_ha
    from {{ ref('stg_nso_estimates__agriculture_local_2021_22') }} l
    inner join {{ ref('int_nsca_places') }} n
        on n.source_table = 'technical report' and n.ocha_pcode = l.ocha_pcode
),

long as (
    select place_id, 'agricultural_holdings' as indicator_id, 'count' as unit_id,
           cast(holdings as double) as v, null as land_type
    from summary
    union all
    select place_id, 'agricultural_parcels', 'count', cast(parcels as double), null
    from summary
    union all
    select place_id, 'agricultural_holding_area', 'hectares', area_ha, 'all' from summary
    union all
    select place_id, 'agricultural_holding_area', 'hectares', wet_ha, 'wet' from summary
    union all
    select place_id, 'agricultural_holding_area', 'hectares', dry_ha, 'dry' from summary
    union all
    select place_id, 'agricultural_holding_area', 'hectares', area_ha, 'all' from local_
)

select
    'nso-nsca-2021-22'                          as dataset_id,
    indicator_id,
    place_id,
    date '2022-04-19'                           as period_start,
    date '2022-06-02'                           as period_end,
    'instant'                                   as period_type,
    v                                           as value_numeric,
    cast(null as varchar)                       as value_text,
    unit_id,
    'estimate'                                  as status,
    case when land_type is null
        then cast([] as struct(dimension_id varchar, member_id varchar)[])
        else [struct_pack(dimension_id := 'land_type', member_id := land_type)]
    end                                         as dimensions
from long
