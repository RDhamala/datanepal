/*
  Literacy. Published as three indicators rather than one, deliberately.

  A rate on its own cannot be re-aggregated: averaging the literacy rates of two
  local units of different sizes is wrong, and a consumer who only has the rate
  has no way to do it correctly. So the numerator and the denominator are
  published alongside it, both additive, and the rate is marked is_additive =
  false. That is the difference between publishing a number and publishing data.
*/

with census_literacy_base as (
    select
        pl.place_id,
        lit.sex,
        lit.population_5plus,
        lit.can_read_and_write
    from {{ ref('stg_nso__census_literacy') }} lit
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = lit.level
       and coalesce(pl.district_name, '~') = coalesce(lit.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(lit.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(lit.unit_type, '~')
    where lit.level in ('province', 'district', 'local')
),

census_literacy_shaped as (
    select
        'nso-nphc-2021'       as dataset_id,
        m.indicator_id,
        b.place_id,
        date '2021-11-25'     as period_start,
        date '2021-11-25'     as period_end,
        'instant'             as period_type,
        m.value               as value_numeric,
        cast(null as varchar) as value_text,
        m.unit_id,
        'actual'              as status,
        [struct_pack(dimension_id := 'sex', member_id := b.sex)] as dimensions
    from census_literacy_base b
    cross join unnest([
        struct_pack(
            indicator_id := 'population_5plus',
            unit_id := 'persons',
            value := cast(b.population_5plus as double)
        ),
        struct_pack(
            indicator_id := 'literate_population',
            unit_id := 'persons',
            value := cast(b.can_read_and_write as double)
        ),
        struct_pack(
            indicator_id := 'literacy_rate',
            unit_id := 'percent',
            -- Percent, 0-100, to match the `percent` unit. Storing a 0-1 share
            -- against a 0-100 unit is how "female share 0.5%" reached a page.
            value := case
                when b.population_5plus > 0
                then 100.0 * b.can_read_and_write / b.population_5plus
            end
        )
    ]) as t(m)
    where m.value is not null
),

/*
  National literacy, aggregated from the provinces.

  NSO's literacy table has no Nepal row -- it starts at province level -- so
  without this every place page could compare a district to its province and
  then stop, which is exactly the "is this high or low" question left half
  answered.

  This is an aggregation, not an estimate. population_5plus and
  literate_population are both additive, the province sums and the district sums
  agree to the person (26,725,295 and 20,377,980 either way), and the implied
  rate of 76.25% matches the national figure NSO publishes in its own commentary.
  The rate is recomputed from the summed components rather than averaged from the
  province rates, because averaging rates across places of different sizes is
  wrong and is the single most common way a derived national figure goes bad.
*/
census_literacy_national_base as (
    select
        d.member_id                                     as sex,
        sum(case when o.indicator_id = 'population_5plus'
                 then o.value_numeric end)              as population_5plus,
        sum(case when o.indicator_id = 'literate_population'
                 then o.value_numeric end)              as literate_population
    from census_literacy_shaped o
    inner join {{ ref('int_places') }} p on p.place_id = o.place_id
    cross join unnest(o.dimensions) as t(d)
    where p.place_type = 'province'
      and d.dimension_id = 'sex'
    group by d.member_id
),

census_literacy_national as (
    select
        'nso-nphc-2021'       as dataset_id,
        m.indicator_id,
        c.place_id,
        date '2021-11-25'     as period_start,
        date '2021-11-25'     as period_end,
        'instant'             as period_type,
        m.value               as value_numeric,
        cast(null as varchar) as value_text,
        m.unit_id,
        'actual'              as status,
        [struct_pack(dimension_id := 'sex', member_id := b.sex)] as dimensions
    from census_literacy_national_base b
    cross join (
        select place_id from {{ ref('int_places') }} where place_type = 'country'
    ) c
    cross join unnest([
        struct_pack(
            indicator_id := 'population_5plus',
            unit_id := 'persons',
            value := b.population_5plus
        ),
        struct_pack(
            indicator_id := 'literate_population',
            unit_id := 'persons',
            value := b.literate_population
        ),
        struct_pack(
            indicator_id := 'literacy_rate',
            unit_id := 'percent',
            value := case
                when b.population_5plus > 0
                then 100.0 * b.literate_population / b.population_5plus
            end
        )
    ]) as t(m)
    where m.value is not null
),

/*
  Literacy as a composition, not just a rate.

  The census reports four exhaustive literacy statuses that sum to the 5-plus
  population, and until now only one of them was published: the literate count
  and the rate derived from it. That left the site able to say "72.4% literate"
  and unable to say what the other 27.6% consists of -- and "cannot read or
  write" and "can read only" are materially different situations.

  Emitted as additional dimension members on population_5plus rather than as new
  indicators, which is what the dimension system is for. The existing sex-only
  rows are untouched: `sex=all` and `sex=all|literacy_status=can_read_only` are
  different fingerprints, so nothing collides, and the aggregate selection still
  picks the shorter key as the headline.

  'all' is deliberately not emitted here. It would duplicate the total that the
  sex-only rows already carry, and two rows meaning the same thing is how a
  double count starts.
*/
census_literacy_composition as (
    select
        'nso-nphc-2021'       as dataset_id,
        'population_5plus'    as indicator_id,
        pl.place_id,
        date '2021-11-25'     as period_start,
        date '2021-11-25'     as period_end,
        'instant'             as period_type,
        m.value               as value_numeric,
        cast(null as varchar) as value_text,
        'persons'             as unit_id,
        'actual'              as status,
        [
            struct_pack(dimension_id := 'sex',             member_id := lit.sex),
            struct_pack(dimension_id := 'literacy_status', member_id := m.status)
        ] as dimensions
    from {{ ref('stg_nso__census_literacy') }} lit
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = lit.level
       and coalesce(pl.district_name, '~') = coalesce(lit.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(lit.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(lit.unit_type, '~')
    cross join unnest([
        struct_pack(status := 'can_read_and_write',
                    value := cast(lit.can_read_and_write as double)),
        struct_pack(status := 'can_read_only',
                    value := cast(lit.can_read_only as double)),
        struct_pack(status := 'cannot_read_or_write',
                    value := cast(lit.cannot_read_or_write as double)),
        struct_pack(status := 'not_stated',
                    value := cast(lit.literacy_not_stated as double))
    ]) as t(m)
    where lit.level in ('province', 'district', 'local')
      and m.value is not null
),

/*
  The national literacy composition, aggregated the same way as the rate.

  Without this the country has a literacy rate but no breakdown, so the Education
  topic page could state 76.2% and not what the remaining 23.8% consists of --
  the exact gap the composition chart exists to close, reappearing one level up.

  Same reasoning as the national rate above: the four statuses are counts, counts
  are additive, and the province sums reconcile with the district sums exactly.
*/
census_literacy_composition_national as (
    select
        'nso-nphc-2021'       as dataset_id,
        'population_5plus'    as indicator_id,
        c.place_id,
        date '2021-11-25'     as period_start,
        date '2021-11-25'     as period_end,
        'instant'             as period_type,
        b.value               as value_numeric,
        cast(null as varchar) as value_text,
        'persons'             as unit_id,
        'actual'              as status,
        [
            struct_pack(dimension_id := 'sex',             member_id := b.sex),
            struct_pack(dimension_id := 'literacy_status', member_id := b.status)
        ] as dimensions
    from (
        select
            sx.member_id  as sex,
            ls.member_id  as status,
            sum(o.value_numeric) as value
        from census_literacy_composition o
        inner join {{ ref('int_places') }} p on p.place_id = o.place_id
        cross join unnest(o.dimensions) as t1(sx)
        cross join unnest(o.dimensions) as t2(ls)
        where p.place_type = 'province'
          and sx.dimension_id = 'sex'
          and ls.dimension_id = 'literacy_status'
        group by sx.member_id, ls.member_id
    ) b
    cross join (
        select place_id from {{ ref('int_places') }} where place_type = 'country'
    ) c
    where b.value is not null
)

select * from census_literacy_shaped
union all by name
select * from census_literacy_national
union all by name
select * from census_literacy_composition
union all by name
select * from census_literacy_composition_national
