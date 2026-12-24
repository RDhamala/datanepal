{{ config(materialized = 'table') }}

/*
  Census 2021 figures for every ward, in the canonical observation shape.
  See docs/adr/0015 for why they are not unioned into int_observations.

  The indicators, units and dimension keys are exactly those the same census
  publishes for local units, so a ward's row and its municipality's row differ
  only in place_id. assert_wards_reconcile_to_local_units relies on that: it
  sums wards by (local unit, indicator, dimension key) and compares every
  additive figure with the published one.

  dimension_key is written out rather than built from a struct list. The
  members in each key are in the sorted order int_observations produces, and
  the same reconciliation fails if they are not.
*/

with population as (
    select w.district_name, w.base_name, w.unit_type, w.ward_no,
           m.indicator_id, m.unit_id, m.dimension_key, cast(m.n as double) as value_numeric
    from {{ ref('stg_nso__ward_population') }} w
    cross join unnest([
        struct_pack(indicator_id := 'households', unit_id := 'households',
                    dimension_key := 'residence_type=household', n := w.households),
        struct_pack(indicator_id := 'population', unit_id := 'persons',
                    dimension_key := 'residence_type=household|sex=all', n := w.population_total),
        struct_pack(indicator_id := 'population', unit_id := 'persons',
                    dimension_key := 'residence_type=household|sex=male', n := w.population_male),
        struct_pack(indicator_id := 'population', unit_id := 'persons',
                    dimension_key := 'residence_type=household|sex=female', n := w.population_female)
    ]) as t(m)
),

ages as (
    select w.district_name, w.base_name, w.unit_type, w.ward_no,
           'population' as indicator_id, 'persons' as unit_id,
           'age_band=' || w.age_band || '|residence_type=household|sex=' || m.sex as dimension_key,
           cast(m.n as double) as value_numeric
    from {{ ref('stg_nso__ward_age_sex') }} w
    cross join unnest([
        struct_pack(sex := 'all',    n := w.population_total),
        struct_pack(sex := 'male',   n := w.population_male),
        struct_pack(sex := 'female', n := w.population_female)
    ]) as t(m)
    where w.age_band <> 'all'
),

-- As for local units: the count, its base and the rate, so nobody has to
-- average rates across wards of different sizes, and the four statuses.
literacy as (
    select w.district_name, w.base_name, w.unit_type, w.ward_no,
           m.indicator_id, m.unit_id, m.dimension_key, m.n as value_numeric
    from {{ ref('stg_nso__ward_literacy') }} w
    cross join unnest([
        struct_pack(indicator_id := 'population_5plus', unit_id := 'persons',
                    dimension_key := 'sex=' || w.sex, n := cast(w.population_5plus as double)),
        struct_pack(indicator_id := 'literate_population', unit_id := 'persons',
                    dimension_key := 'sex=' || w.sex, n := cast(w.can_read_and_write as double)),
        struct_pack(indicator_id := 'literacy_rate', unit_id := 'percent',
                    dimension_key := 'sex=' || w.sex,
                    n := case when w.population_5plus > 0
                              then 100.0 * w.can_read_and_write / w.population_5plus end),
        struct_pack(indicator_id := 'population_5plus', unit_id := 'persons',
                    dimension_key := 'literacy_status=can_read_and_write|sex=' || w.sex,
                    n := cast(w.can_read_and_write as double)),
        struct_pack(indicator_id := 'population_5plus', unit_id := 'persons',
                    dimension_key := 'literacy_status=can_read_only|sex=' || w.sex,
                    n := cast(w.can_read_only as double)),
        struct_pack(indicator_id := 'population_5plus', unit_id := 'persons',
                    dimension_key := 'literacy_status=cannot_read_or_write|sex=' || w.sex,
                    n := cast(w.cannot_read_or_write as double)),
        struct_pack(indicator_id := 'population_5plus', unit_id := 'persons',
                    dimension_key := 'literacy_status=not_stated|sex=' || w.sex,
                    n := cast(w.literacy_not_stated as double))
    ]) as t(m)
    where m.n is not null
),

household_characteristics as (
    select district_name, base_name, unit_type, ward_no,
           case dimension_id
               when 'house_ownership'       then 'households_by_house_ownership'
               when 'outer_wall_material'   then 'households_by_wall_material'
               when 'roof_material'         then 'households_by_roof_material'
               when 'drinking_water_source' then 'households_by_drinking_water'
               when 'cooking_fuel'          then 'households_by_cooking_fuel'
               when 'lighting_source'       then 'households_by_lighting'
               when 'toilet_type'           then 'households_by_toilet'
           end as indicator_id,
           'households' as unit_id,
           dimension_id || '=' || member_id as dimension_key,
           cast(households as double) as value_numeric
    from {{ ref('stg_nso__ward_household_characteristics') }}
),

-- Birthplace against the ward's local unit, not the ward: that is how NSO asks
-- it, and what lets the wards sum to the local figure.
birthplace as (
    select w.district_name, w.base_name, w.unit_type, w.ward_no,
           'population_by_birthplace' as indicator_id, 'persons' as unit_id,
           'birthplace=' || m.member_id || '|sex=all' as dimension_key,
           cast(m.n as double) as value_numeric
    from {{ ref('stg_nso__ward_birthplace') }} w
    cross join unnest([
        struct_pack(member_id := 'all',                n := w.population_total),
        struct_pack(member_id := 'same_local_unit',    n := w.born_same_local_unit),
        struct_pack(member_id := 'elsewhere_in_nepal', n := w.born_elsewhere_in_nepal),
        struct_pack(member_id := 'abroad',             n := w.born_abroad),
        struct_pack(member_id := 'not_stated',         n := w.birthplace_not_stated)
    ]) as t(m)
),

-- Children aged 5 and below by birth registration, keyed as the local units'.
birth_registration as (
    select w.district_name, w.base_name, w.unit_type, w.ward_no,
           'population_by_birth_registration' as indicator_id, 'persons' as unit_id,
           'birth_registration=' || w.member_id || '|sex=' || m.sex as dimension_key,
           cast(m.n as double) as value_numeric
    from {{ ref('stg_nso__ward_birth_registration') }} w
    cross join unnest([
        struct_pack(sex := 'all',    n := w.children_total),
        struct_pack(sex := 'male',   n := w.children_male),
        struct_pack(sex := 'female', n := w.children_female)
    ]) as t(m)
),

unioned as (
    select * from population
    union all by name select * from ages
    union all by name select * from literacy
    union all by name select * from household_characteristics
    union all by name select * from birthplace
    union all by name select * from birth_registration
)

-- Inner join: a row that resolves to no ward would vanish here, so
-- assert_ward_coverage_is_total counts every ward under every key.
select
    'nso-nphc-2021'      as dataset_id,
    u.indicator_id,
    w.place_id,
    w.parent_place_id,
    date '2021-11-25'    as period_start,
    date '2021-11-25'    as period_end,
    'instant'            as period_type,
    u.value_numeric,
    u.unit_id,
    'actual'             as status,
    u.dimension_key
from unioned u
inner join {{ ref('int_wards') }} w using (district_name, base_name, unit_type, ward_no)
