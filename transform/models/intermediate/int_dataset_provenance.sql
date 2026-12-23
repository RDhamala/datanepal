{{ config(materialized = 'table') }}

/*
  The provenance dates that can be read from the data rather than typed into
  the catalog: when each dataset was last retrieved, and the span it covers.

  These were hand-maintained in the catalog source YAML, and nothing in the
  pipeline ever updated them. After the 2026-12-15 refresh every source still
  claimed to have been retrieved on 2026-08-23, the World Bank's coverage still
  ended at 2024 with eleven indicators reaching 2025, and COD-AB still said
  2024 for a release whose stated reference period runs to 2026-09-30. On a
  platform whose argument is provenance, a date that understates freshness is
  still a false date, and it got more wrong with every monthly run.

  retrieved      the latest successful dlt load of the dataset's raw schema.
                 Where a dataset loads through two schemas (COD-AB's table and
                 its geometry), the older of the two: the dataset is only as
                 fresh as its stalest part.
  time_coverage  first-last year of the dataset's observations. COD-AB has no
                 observations, so it uses OCHA's own stated reference period
                 from the HDX package metadata. A dataset with neither (the
                 Wikidata names) is a live snapshot, so it covers the year it
                 was retrieved.
*/

{#- A raw schema maps to one dataset, or to a list when one connector feeds
    several datasets (ADB's KIDB lands one table that splits by producer). -#}
{% set raw_schemas = {
    'raw_adb_kidb':       ['adb-kidb-nso', 'adb-kidb-nrb'],
    'raw_bipad_incidents': 'bipad-incidents',
    'raw_ecn_hor':        'ecn-hor-2026',
    'raw_hdx_admin':      'cod-ab-npl',
    'raw_hdx_boundaries': 'cod-ab-npl',
    'raw_hdx_population': 'cod-ps-npl',
    'raw_mohp_facilities': 'mohp-nhfr',
    'raw_mof_transfers':  'mof-intergovernmental-transfers',
    'raw_nrb_cpi':            'nrb-cpi',
    'raw_nrb_foreign_trade':  'nrb-foreign-trade',
    'raw_nrb_provincial_gdp': 'nrb-provincial-gdp',
    'raw_fcgo_statements': 'fcgo-consolidated-financial-statements',
    'raw_nso_census':     'nso-nphc-2021',
    'raw_nso_estimates':  'nso-poverty-2023',
    'raw_nso_population_groups': 'nso-nphc-2021',
    'raw_nso_wards':      'nso-nphc-2021',
    'raw_nso_work':       'nso-nphc-2021',
    'raw_wfp_food_prices': 'wfp-food-prices',
    'raw_wfp_rainfall':   'wfp-rainfall-npl',
    'raw_wikidata_names': 'wikidata-np-places',
    'raw_worldbank':      'worldbank-npl',
} %}

with loads as (
    {% set selects = [] %}
    {% for schema, datasets in raw_schemas.items() %}
    {% for dataset_id in (datasets if datasets is not string else [datasets]) %}
    {% do selects.append(
        "select '" ~ dataset_id ~ "' as dataset_id, max(inserted_at) as last_load from "
        ~ source(schema, '_dlt_loads') ~ " where status = 0"
    ) %}
    {% endfor %}
    {% endfor %}
    {{ selects | join('\n    union all\n    ') }}
),

retrieved as (
    select
        dataset_id,
        -- The health facility registry loads from dated recordings, so a
        -- monthly load of an old one must not claim a new retrieval.
        case dataset_id
            when 'mohp-nhfr' then (
                select max(recorded_on) from {{ ref('stg_mohp__facility_counts') }}
            )
            else cast(timezone('UTC', min(last_load)) as date)
        end as retrieved
    from loads
    group by dataset_id
),

observed as (
    select
        dataset_id,
        min(year(period_start)) as first_year,
        max(year(period_end))   as last_year
    from {{ ref('int_observations') }}
    group by dataset_id
),

stated as (
    select
        'cod-ab-npl'                                       as dataset_id,
        year(cast(reference_start as date))                as first_year,
        year(cast(coalesce(reference_end, last_modified) as date)) as last_year
    from {{ source('raw_hdx_admin', 'package') }}
),

spans as (
    select * from observed
    union all
    select * from stated
    where dataset_id not in (select dataset_id from observed)
)

select
    r.dataset_id,
    r.retrieved,
    case
        when s.first_year is null then cast(year(r.retrieved) as varchar)
        when s.first_year = s.last_year then cast(s.first_year as varchar)
        else s.first_year || '-' || s.last_year
    end as time_coverage
from retrieved r
left join spans s using (dataset_id)
