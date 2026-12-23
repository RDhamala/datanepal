{{ config(materialized = 'table') }}

/*
  BIPAD's disaster records, at the places and years they can bear (ADR-0018).

  Three limits, each found in the records themselves:

  Hazards. Seven kinds that are recorded in every year. BIPAD's other kinds
  come and go: 346 people drowned in the 2018 records and none in any later
  year, and snake bites went from 25 records a year to 1,783. In a total they
  would read as deaths rising and falling.

  Years. From 2018, when recording changed and Nepal's 77 districts were in
  use, to the last calendar year that is over.

  Places. Nepal, provinces and districts for each year. Local governments only
  as one total for 2018 to 2022. Before then, and for about half the records
  since, an incident is filed under one fixed ward of its district, so a count
  for that ward's local government would be mostly other places' disasters.

  A place, year and hazard with no record has no row. It is not a zero: nothing
  says the portal was told.
*/

{% set local_from, local_to = 2018, 2022 %}

with hazards(hazard, member_id) as (
    values
        ('Fire', 'fire'),
        ('Forest Fire', 'fire'),
        ('Flood', 'flood'),
        ('Landslide', 'landslide'),
        ('Heavy Rainfall', 'heavy_rain'),
        ('Thunderbolt', 'lightning'),
        ('Wind Storm', 'wind_storm'),
        ('Storm', 'wind_storm'),
        ('Earthquake', 'earthquake')
),

records as (
    select t.*, h.member_id, dx.ocha_pcode as district_pcode, mx.ocha_pcode as local_pcode
    from {{ ref('stg_bipad__incident_totals') }} t
    inner join hazards h using (hazard)
    inner join {{ ref('bipad_district_crosswalk') }} dx using (district_id)
    -- Protected areas are in a district and in no local government.
    left join {{ ref('bipad_municipality_crosswalk') }} mx using (municipality_id)
    where t.year >= 2018 and t.is_complete_year
),

placed as (
    select 'NP' as pcode, year as first_year, year as last_year, records.* from records
    union all
    select left(district_pcode, 4), year, year, records.* from records
    union all
    select district_pcode, year, year, records.* from records
    union all
    select local_pcode, {{ local_from }}, {{ local_to }}, records.* from records
    where local_pcode is not null and year between {{ local_from }} and {{ local_to }}
),

totals as (
    select
        pcode, first_year, last_year,
        case when grouping(member_id) = 1 then 'all' else member_id end as hazard,
        sum(incidents)        as disaster_incidents,
        sum(deaths)           as disaster_deaths,
        sum(injured)          as disaster_injuries,
        sum(houses_destroyed) as disaster_houses_destroyed
    from placed
    group by pcode, first_year, last_year, rollup (member_id)
),

long as (
    unpivot totals
    on disaster_incidents, disaster_deaths, disaster_injuries, disaster_houses_destroyed
    into name indicator_id value value_numeric
)

select
    l.indicator_id,
    pi.place_id,
    make_date(l.first_year, 1, 1)                                   as period_start,
    make_date(l.last_year, 12, 31)                                  as period_end,
    case when l.first_year = l.last_year then 'year' else 'multi_year' end as period_type,
    cast(l.value_numeric as double)                                 as value_numeric,
    case when l.indicator_id in ('disaster_deaths', 'disaster_injuries')
         then 'persons' else 'count' end                            as unit_id,
    l.hazard
from long l
left join {{ ref('int_place_identifiers') }} pi
    on pi.id_system = 'ocha_pcode' and pi.id_value = l.pcode
