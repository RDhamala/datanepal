/*
  NSO's agriculture census 2021/22 publishes whole, at the levels each table
  covers, and agrees with the national report.

  Expectations come from the source, not from what loaded:
  - holdings, parcels and wet/dry/all land for Nepal, 7 provinces and 77
    districts (85 places); land for 753 local governments;
  - the national report's totals: 4,130,789 holdings, 2,218,409.9 ha and
    11,583,950 parcels (table 1), which the 753 local land estimates must
    reach within 753 halves of a hectare;
  - wet + dry = all land wherever both are published;
  - every row an estimate dated to the fieldwork window;
  - every local holding area with NSO's own interval around it.
  Every row returned is a separate failure.
*/

with a as (
    select o.*, p.admin_level
    from {{ ref('observations') }} o
    inner join {{ ref('places') }} p on p.place_id = o.place_id and p.is_current
    where o.dataset_id = 'nso-nsca-2021-22'
),

coverage as (
    select indicator_id, dimension_key, admin_level, count(distinct place_id) as n
    from a group by all
),

expected(indicator_id, dimension_key, admin_level, n) as (
    values
        ('agricultural_holdings', 'none', 0, 1),
        ('agricultural_holdings', 'none', 1, 7),
        ('agricultural_holdings', 'none', 2, 77),
        ('agricultural_parcels', 'none', 0, 1),
        ('agricultural_parcels', 'none', 1, 7),
        ('agricultural_parcels', 'none', 2, 77),
        ('agricultural_holding_area', 'land_type=all', 0, 1),
        ('agricultural_holding_area', 'land_type=all', 1, 7),
        ('agricultural_holding_area', 'land_type=all', 2, 77),
        ('agricultural_holding_area', 'land_type=all', 3, 753),
        ('agricultural_holding_area', 'land_type=wet', 0, 1),
        ('agricultural_holding_area', 'land_type=wet', 1, 7),
        ('agricultural_holding_area', 'land_type=wet', 2, 77),
        ('agricultural_holding_area', 'land_type=dry', 0, 1),
        ('agricultural_holding_area', 'land_type=dry', 1, 7),
        ('agricultural_holding_area', 'land_type=dry', 2, 77)
),

land as (
    select place_id,
        max(value_numeric) filter (where dimension_key = 'land_type=all') as total,
        max(value_numeric) filter (where dimension_key = 'land_type=wet') as wet,
        max(value_numeric) filter (where dimension_key = 'land_type=dry') as dry
    from a where indicator_id = 'agricultural_holding_area' and admin_level < 3
    group by 1
),

checks as (
    select 'coverage: ' || coalesce(e.indicator_id, c.indicator_id) || ' '
        || coalesce(e.dimension_key, c.dimension_key) || ' level '
        || coalesce(e.admin_level, c.admin_level) || ' got '
        || coalesce(c.n, 0) || ' expected ' || coalesce(e.n, 0) as reason
    from expected e
    full outer join coverage c using (indicator_id, dimension_key, admin_level)
    where coalesce(c.n, 0) <> coalesce(e.n, 0)
    union all
    select 'national ' || indicator_id || ' ' || dimension_key || ': ' || value_numeric
    from a
    where admin_level = 0 and (
        (indicator_id = 'agricultural_holdings' and value_numeric <> 4130789)
        or (indicator_id = 'agricultural_parcels' and value_numeric <> 11583950)
        or (indicator_id = 'agricultural_holding_area' and dimension_key = 'land_type=all'
            and abs(value_numeric - 2218409.9) > 0.05))
    union all
    select 'local land sums to ' || sum(value_numeric)
    from a where indicator_id = 'agricultural_holding_area' and admin_level = 3
    having abs(sum(value_numeric) - 2218409.9) > 753 * 0.5
    union all
    select 'wet + dry <> all at ' || place_id from land
    where abs(wet + dry - total) > 0.101
    union all
    select 'shape: ' || indicator_id || ' ' || status || ' ' || period_start
    from a
    where value_numeric is null or value_numeric <= 0 or status <> 'estimate'
       or period_type <> 'instant' or period_start <> date '2022-04-19'
       or period_end <> date '2022-06-02'
    union all
    select 'local holding area without its interval at ' || a.place_id
    from a
    left join {{ ref('observation_intervals') }} i using (observation_id)
    where a.admin_level = 3
      and (i.observation_id is null or i.interval_basis <> 'published'
           or not a.value_numeric between i.lower_95 and i.upper_95)
)

select * from checks
