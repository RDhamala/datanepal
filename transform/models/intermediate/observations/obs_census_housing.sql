/*
  Household amenities: drinking water, cooking fuel, lighting, toilet.

  Four indicators, one per census table, each a partition of private
  households over its own dimension, with the table's row total as member
  'all'. Counts only. No "access" rate is derived: which categories count as
  improved water or sanitation is a definitional choice (the JMP ladder makes
  it one way, national policy another), and publishing one here would be this
  project making it on the census's behalf. The partition lets anyone make it.

  These count private households -- 6,660,841 nationally -- and are not the
  same population as `households`, which also counts each institution as one
  household. That is why they are separate indicators rather than more
  dimension members on `households`: a member 'all' that disagrees with the
  headline it sits under is a double count waiting to be summed.
*/

with census_household_amenities as (
    select
        'nso-nphc-2021'                              as dataset_id,
        case a.dimension_id
            when 'drinking_water_source' then 'households_by_drinking_water'
            when 'cooking_fuel'          then 'households_by_cooking_fuel'
            when 'lighting_source'       then 'households_by_lighting'
            when 'toilet_type'           then 'households_by_toilet'
        end                                          as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.households as double)                 as value_numeric,
        cast(null as varchar)                        as value_text,
        'households'                                 as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := a.dimension_id, member_id := a.member_id)]
                                                     as dimensions
    from {{ ref('stg_nso__census_household_amenities') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

/*
  Housing quality: ownership, outer wall, roof. Three more private-household
  partitions with the same shape and caveats as the amenities above. Counts
  only, for the same reason: whether a wall material is "permanent" is a
  building-code question this project does not answer on the census's behalf.
*/
census_housing_quality as (
    select
        'nso-nphc-2021'                              as dataset_id,
        case a.dimension_id
            when 'house_ownership'     then 'households_by_house_ownership'
            when 'outer_wall_material' then 'households_by_wall_material'
            when 'roof_material'       then 'households_by_roof_material'
        end                                          as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.households as double)                 as value_numeric,
        cast(null as varchar)                        as value_text,
        'households'                                 as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := a.dimension_id, member_id := a.member_id)]
                                                     as dimensions
    from {{ ref('stg_nso__census_housing_quality') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

/*
  Households by size. The one census household indicator whose figures above
  local level include institutions counted as households -- that is how NSO
  publishes Indv02 -- so its 'all' is 6,666,937 nationally where the
  partitions above total 6,660,841. The institutional rows themselves are
  dropped: they belong to no local unit, and a barracks is not a "household
  of 9 or more" a reader should find in a chart.
*/
census_household_size as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'households_by_size'                         as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.households as double)                 as value_numeric,
        cast(null as varchar)                        as value_text,
        'households'                                 as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'household_size', member_id := a.member_id)]
                                                     as dimensions
    from {{ ref('stg_nso__census_household_size') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
),

/*
  Household amenities and assets owned, radio to air conditioner. NOT a
  partition: the table is multi-response, a household appearing under every
  facility it owns, so these members must never be summed or drawn as shares
  of one bar. 'none' and 'at_least_one' are the only members that partition
  'all'. The indicator is still additive across places.
*/
census_household_facilities as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'households_by_facility'                     as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.households as double)                 as value_numeric,
        cast(null as varchar)                        as value_text,
        'households'                                 as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'household_facility', member_id := a.member_id)]
                                                     as dimensions
    from {{ ref('stg_nso__census_household_facilities') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
)

select * from census_household_amenities
union all by name
select * from census_housing_quality
union all by name
select * from census_household_size
union all by name
select * from census_household_facilities
