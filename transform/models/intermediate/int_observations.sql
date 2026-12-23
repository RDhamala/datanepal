{{ config(materialized = 'table') }}

/*
  The canonical fact table.

  One row per measurement:

      dataset × indicator × place? × period × dimension-set → value

  This shape replaced an earlier one that carried `sex` and `age_band` as real
  columns. That was defensible while population was the only dataset and fails
  for almost everything else: budgets need ministry and economic classification,
  elections need candidate and party, commodity prices need commodity and
  variety, school counts need level and management. Adding a column per
  dimension produces exactly the wide table of nullable columns that becomes
  impossible to reason about at twenty datasets.

  Design decisions worth stating, because each was a real choice:

  `place_id` is NULLABLE. Not every measurement is geographic. National-only
  series attach to the country place, but a genuinely non-spatial indicator
  should not have to invent a place to exist.

  `period_start` / `period_end` are DATES, with `period_type` naming the shape.
  An integer year cannot express monthly inflation, a Nepali fiscal year
  (mid-July to mid-July, spanning two Gregorian years), or a weekly commodity
  price. A start/end pair expresses all of them, and `period_type` keeps them
  distinguishable rather than merely comparable.

  `value_numeric` and `value_text` are separate. Most observations are numbers,
  but some are categorical -- the winning party in a constituency, a
  qualitative status. Coercing those to codes in a numeric column loses their
  meaning.

  Currency and price basis live in `unit_id`, not in their own columns.
  'US dollars, current prices' and 'US dollars, constant 2015 prices' are
  different units, and treating them as one unit plus a modifier invites
  comparing them.

  `status` distinguishes a suppressed value from a zero from an unobserved one.
  A NULL value with status 'suppressed' is information; a NULL with no status is
  a bug.

  `dimension_key` is a deterministic fingerprint of the observation's dimension
  members. It exists so uniqueness is testable on this table alone, without
  joining the long dimension table -- duplicate detection is the check most
  likely to be needed and least affordable to make expensive.
*/

with population as (
    select
        'cod-ps-npl'                                as dataset_id,
        'population'                                as indicator_id,
        p.place_id,
        -- COD-PS publishes calendar-year estimates.
        make_date(s.year, 1, 1)                     as period_start,
        make_date(s.year, 12, 31)                   as period_end,
        'year'                                      as period_type,
        cast(s.population as double)                as value_numeric,
        cast(null as varchar)                       as value_text,
        'persons'                                   as unit_id,
        -- Everything after the 2021 census is a projection, and saying so is
        -- the difference between a usable figure and a misleading one.
        case when s.year <= 2021 then 'actual' else 'projection' end as status,
        s.sex,
        s.age_band
    from {{ ref('stg_hdx__population') }} s
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = s.place_pcode
    inner join {{ ref('int_places') }} p on p.place_id = pi.place_id
),

population_shaped as (
    select
        dataset_id, indicator_id, place_id,
        period_start, period_end, period_type,
        value_numeric, value_text, unit_id, status,
        -- Dimension members, ordered canonically so the fingerprint is stable.
        [
            struct_pack(dimension_id := 'sex',       member_id := sex),
            struct_pack(dimension_id := 'age_band',  member_id := age_band)
        ] as dimensions
    from population
),

economy as (
    select
        'worldbank-npl'                             as dataset_id,
        s.indicator_id,
        p.place_id,
        make_date(s.year, 1, 1)                     as period_start,
        make_date(s.year, 12, 31)                   as period_end,
        'year'                                      as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        s.unit_id,
        s.status,
        -- No dimensions: a national annual rate is fully identified by
        -- indicator, place, and period. This is the case the previous schema
        -- could not express without meaningless nulls in sex and age_band.
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('stg_worldbank__indicators') }} s
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'iso_3166_1_alpha2' and pi.id_value = s.country_code
    inner join {{ ref('int_places') }} p on p.place_id = pi.place_id

    -- WDI stopped returning Nepal's 2017–2025 calendar-year CPI in December
    -- 2026. Retain only those previously published years at their original
    -- vintage. Live rows always take precedence. No other gap is filled.
    union all
    select
        h.dataset_id, h.indicator_id, h.place_id, h.period_start, h.period_end,
        h.period_type, h.value_numeric, h.value_text, h.unit_id, h.status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from read_parquet('../history/observation_history.parquet') h
    where h.is_current
      and h.dataset_id = 'worldbank-npl'
      and h.indicator_id = 'cpi_inflation_annual'
      and h.period_type = 'year' and h.unit_id = 'percent'
      and h.dimension_key = 'none' and h.value_numeric is not null
      and year(h.period_start) between 2017 and 2025
      and not exists (
          select 1 from {{ ref('stg_worldbank__indicators') }} w
          where w.indicator_id = h.indicator_id and w.year = year(h.period_start)
      )
      and not exists (
          select 1 from {{ ref('expected_withdrawals') }} e
          where e.dataset_id = h.dataset_id and e.indicator_id = h.indicator_id
            and (e.period_start is null or e.period_start = h.period_start)
      )
),


/* ------------------------------------------------- provincial accounts */

/*
  NRB's compilation of NSO's provincial accounts: GDP at producers' prices
  at current prices, per province and nationally, per fiscal year. The
  workbook prints millions of rupees; the platform publishes rupees, as the
  budget tables already do, so the figure is scaled here and nowhere else.

  Blocks reach the spine through nrb_province_crosswalk (the workbook's own
  spellings differ from the spine's), and fiscal years through the cited
  np_fiscal_years seed, never a computed date. Both joins are inner, so a
  block or year that fails to resolve drops out silently HERE -- which is
  why assert_nrb_provincial_gdp_is_total counts staging rows against
  published rows and fails the build on any difference.

  The file marks its newest year P (preliminary) and the one before R
  (revised). R is still an actual -- a revised national account is the
  account -- while P becomes status 'provisional' so the page says so.
*/
nrb_provincial_gdp as (
    select
        'nrb-provincial-gdp'                        as dataset_id,
        'gdp_current_npr'                           as indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        cast(s.gdp_mn_npr * 1000000 as double)      as value_numeric,
        cast(null as varchar)                       as value_text,
        'npr_current'                               as unit_id,
        case when s.flag = 'P' then 'provisional' else 'actual' end as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('stg_nrb__provincial_gdp') }} s
    inner join {{ ref('nrb_province_crosswalk') }} x on x.nrb_block = s.block
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = x.ocha_pcode
),


/* --------------------------------------------------------------- prices */

/*
  NRB's National Consumer Price Index: annual average inflation by Nepal's
  fiscal year, overall and for food and non-food, as NRB prints it. A rate,
  status 'actual'. Distinct from the World Bank's calendar-year
  cpi_inflation_annual, which is compiled from the same index on another
  period: different observations of related things, never averaged together.

  Years reach dates only through the cited np_fiscal_years seed, on an inner
  join, so years the seed does not yet hold (before 2075/76) stay in staging
  and are not published. assert_nrb_cpi_is_total checks that every year the
  seed does hold is published, in all three groups.
*/
nrb_cpi as (
    select
        'nrb-cpi'                                   as dataset_id,
        'cpi_inflation_fiscal_year'                 as indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.pct_change                                as value_numeric,
        cast(null as varchar)                       as value_text,
        'percent'                                   as unit_id,
        'actual'                                    as status,
        [struct_pack(dimension_id := 'cpi_group', member_id := s.cpi_group)] as dimensions
    from {{ ref('stg_nrb__cpi_national') }} s
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
),


/* ------------------------------------------------------ merchandise trade */

/*
  NRB's customs-based merchandise trade: exports and imports by partner and by
  SITC section, and the balance by partner. A total carries its 'all' members,
  so nothing here is a bare row that a sum could double-count by accident.

  Exports to China by goods are missing for 2075/76 in NRB's own file; that
  year's total is present. Amounts arrive in million rupees. Years reach dates
  through np_fiscal_years on an inner join, as for the CPI.
*/
nrb_foreign_trade as (
    select
        'nrb-foreign-trade'                         as dataset_id,
        case s.flow
            when 'exports' then 'merchandise_exports_npr'
            when 'imports' then 'merchandise_imports_npr'
            when 'balance' then 'merchandise_trade_balance_npr'
        end                                         as indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.value_mn_npr * 1000000                    as value_numeric,
        cast(null as varchar)                       as value_text,
        'npr_current'                               as unit_id,
        case when s.flag = 'P' then 'provisional' else 'actual' end as status,
        case
            when s.flow = 'balance'
                then [struct_pack(dimension_id := 'trade_partner', member_id := s.trade_partner)]
            else [
                struct_pack(dimension_id := 'trade_partner', member_id := s.trade_partner),
                struct_pack(dimension_id := 'goods_group', member_id := s.goods_group)
            ]
        end                                         as dimensions
    from {{ ref('stg_nrb__foreign_trade') }} s
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
),


/* ------------------------------------------- ADB Key Indicators Database */

/*
  NSO's national accounts and NRB's current account, as ADB's Key
  Indicators Database compiles them: one dataset per producing agency
  (adb-kidb-nso, adb-kidb-nrb), with ADB as where the copy came from.
  adb_kidb_series says which codes publish and as what; codes fetched only
  for checking (GDP, GVA, net taxes, merchandise trade) carry publish = false and stop here.

  National only, no dimensions. Years reach dates through the cited
  np_fiscal_years seed on an inner join, as for NRB's CPI, so years before
  2075/76 stay in staging; assert_adb_kidb_is_total checks every dateable
  year is published. ADB flags P (provisional) on none of these series
  today, B (break in series) only before the seeded years; a B would
  publish as actual, with the break noted in the catalog caveats.
*/
adb_kidb as (
    select
        m.dataset_id,
        m.indicator_id,
        pi.place_id,
        fy.period_start,
        fy.period_end,
        'fiscal_year'                               as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        m.unit_id,
        case when s.obs_status = 'P' then 'provisional' else 'actual' end as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('stg_adb__kidb') }} s
    inner join {{ ref('adb_kidb_series') }} m on m.adb_code = s.adb_code and m.publish
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = 'NP'
),

/* ------------------------------------------------------------ census 2021 */

/*
  NSO census population and households.

  Two things make this structurally unlike the UNFPA series above, and both are
  the point of adding it:

  It reaches local government, which no other source does -- 753 places that
  previously had geometry and a name but not a single statistic.

  It carries a `residence_type` dimension. Local-unit figures are household
  population; each district additionally reports institutional population
  (barracks, hostels, prisons, hospitals) belonging to no local unit. Without
  that dimension, districts would not equal the sum of their local units and
  every per-capita figure below district level would be quietly wrong by
  239,098 people nationally.
*/
census_population_long as (
    select
        pl.place_id,
        pop.level,
        -- The census reference date. A census is an enumeration on a date, not
        -- a calendar-year average, but period_type 'year' keeps it comparable
        -- with the annual series it sits beside.
        case
            when pop.level = 'institutional' then 'institutional'
            when pop.level = 'local' then 'household'
            else 'all'
        end as residence_type,
        sex_col.sex,
        sex_col.value
    from {{ ref('stg_nso__census_population') }} pop
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = pop.level
       and coalesce(pl.district_name, '~') = coalesce(pop.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(pop.base_name, '~')
       -- unit_type is part of the key, not decoration: without it, two
       -- crosswalk rows differing only by type fan every observation out.
       and coalesce(pl.unit_type, '~') = coalesce(pop.unit_type, '~')
    cross join unnest([
        struct_pack(sex := 'all',    value := pop.population_total),
        struct_pack(sex := 'male',   value := pop.population_male),
        struct_pack(sex := 'female', value := pop.population_female)
    ]) as t(sex_col)
    where sex_col.value is not null
),

census_population_shaped as (
    select
        'nso-nphc-2021'                as dataset_id,
        'population'                   as indicator_id,
        place_id,
        date '2021-11-25'              as period_start,
        date '2021-11-25'              as period_end,
        'instant'                      as period_type,
        cast(value as double)          as value_numeric,
        cast(null as varchar)          as value_text,
        'persons'                      as unit_id,
        'actual'                       as status,
        [
            struct_pack(dimension_id := 'sex',            member_id := sex),
            struct_pack(dimension_id := 'residence_type', member_id := residence_type)
        ] as dimensions
    from census_population_long
),

census_households as (
    select
        'nso-nphc-2021'                          as dataset_id,
        'households'                             as indicator_id,
        pl.place_id,
        date '2021-11-25'                        as period_start,
        date '2021-11-25'                        as period_end,
        'instant'                                as period_type,
        cast(pop.households as double)           as value_numeric,
        cast(null as varchar)                    as value_text,
        'households'                             as unit_id,
        'actual'                                 as status,
        [
            struct_pack(
                dimension_id := 'residence_type',
                member_id := case
                    when pop.level = 'institutional' then 'institutional'
                    when pop.level = 'local' then 'household'
                    else 'all'
                end
            )
        ] as dimensions
    from {{ ref('stg_nso__census_population') }} pop
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = pop.level
       and coalesce(pl.district_name, '~') = coalesce(pop.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(pop.base_name, '~')
       -- unit_type is part of the key, not decoration: without it, two
       -- crosswalk rows differing only by type fan every observation out.
       and coalesce(pl.unit_type, '~') = coalesce(pop.unit_type, '~')
    where pop.households is not null
),

/*
  Literacy. Published as three indicators rather than one, deliberately.

  A rate on its own cannot be re-aggregated: averaging the literacy rates of two
  local units of different sizes is wrong, and a consumer who only has the rate
  has no way to do it correctly. So the numerator and the denominator are
  published alongside it, both additive, and the rate is marked is_additive =
  false. That is the difference between publishing a number and publishing data.
*/
census_literacy_base as (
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
),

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
census_household_amenities as (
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
),

/*
  Population absent abroad, by sex. People a household reports as its members
  who were abroad on census day -- not emigrants, since a household that left
  entirely reports nobody.
*/
census_absent_population as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'absent_population_abroad'                   as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.absent_abroad as double)              as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'sex', member_id := a.sex)] as dimensions
    from {{ ref('stg_nso__census_absent_population') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

/*
  Where the absent population went, and why, by sex. Two partitions of the
  same 2,190,592 people absent_population_abroad counts, from Hhld19 and
  Hhld20. The destination is a region, not a country list -- NSO groups
  everything beyond India into SAARC, ASEAN, the Middle East and so on -- and
  its Nepali table title reads "country gone to", i.e. destination.
*/
census_absent_characteristics as (
    select
        'nso-nphc-2021'                              as dataset_id,
        case a.dimension_id
            when 'absence_country' then 'absent_population_by_country'
            when 'absence_reason'  then 'absent_population_by_reason'
        end                                          as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := a.dimension_id, member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_absent_characteristics') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

/*
  Census population by five-year age group and sex, joining the same
  'population' indicator and age_band vocabulary the COD-PS projections use.
  That is what puts an age pyramid on every local-government page: populationOf
  draws bands from whichever source publishes them, and below district level
  the census is the only one that does. Only the real bands are published --
  band 'all' would restate Indv01's totals under a second dimension key.

  Districts and provinces gain census bands too, alongside the newer projected
  ones; each carries its own period and status, and the reader-facing choice
  between them is made where it belongs, in the data layer, by period.

  residence_type rides along exactly as it does on the Indv01 rows: a local
  unit's census bands are its household residents, while district, province
  and national bands include the institutional population. That is information
  the reader of the parquet needs, and it is also what lets
  assert_population_hierarchy_sums keep meaning something -- local units sum
  to 239,098 less than the nation by design, and sharing the national rows'
  dimension key would have turned that design into 51 test failures.
*/
census_age_sex as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population'                                 as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := 'sex',      member_id := a.sex),
            struct_pack(dimension_id := 'age_band', member_id := a.age_band),
            struct_pack(
                dimension_id := 'residence_type',
                member_id := case when a.level = 'local' then 'household' else 'all' end
            )
        ]                                            as dimensions
    from {{ ref('stg_nso__census_age_sex') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.age_band != 'all'
),

/*
  Population by disability, educational attainment and usual economic
  activity, each by sex. Institutional rows never reach here: the inner join to
  the crosswalk has no place for them, which is correct -- they are counted in
  their district's row, and in no local unit's.
*/
census_person_characteristics as (
    select
        'nso-nphc-2021'                              as dataset_id,
        case a.dimension_id
            when 'disability'        then 'population_by_disability'
            when 'education_level'   then 'population_by_education_level'
            when 'economic_activity' then 'population_by_economic_activity'
        end                                          as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := a.dimension_id, member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_person_characteristics') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

-- Population by religion and sex, in NSO's ten categories.
census_religion as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population_by_religion'                     as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := 'religion', member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_religion') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    -- The crosswalk resolves an institutional row to its district, which
    -- would publish it as a second set of figures for that district.
    where a.level <> 'institutional'
),

/*
  Population by mother tongue and by caste/ethnicity. dimension_members.name_en
  is NSO's own name for each group, so the group resolves on it. A group that
  failed to resolve would leave its place's members short of 'all', which
  assert_population_groups_reconcile refuses.
*/
census_population_groups as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population_by_' || a.dimension_id           as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := a.dimension_id, member_id := m.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_population_groups') }} a
    inner join {{ ref('seed_dimension_members') }} m
        on m.dimension_id = a.dimension_id
       and {{ nso_norm('m.name_en') }} = {{ nso_norm('a.group_name') }}
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
),

/*
  People who worked in the year before the census, by industry and by
  employment status, each by sex. Not the usual-activity table's population:
  that one counts 10,270,447 usually employed, and these count everyone who
  worked at all, 14,983,310. The two must not be divided by each other.
*/
census_workers as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'population_by_' || a.dimension_id           as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.persons as double)                    as value_numeric,
        cast(null as varchar)                        as value_text,
        'persons'                                    as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := a.dimension_id, member_id := a.member_id),
            struct_pack(dimension_id := 'sex', member_id := a.sex)
        ]                                            as dimensions
    from {{ ref('stg_nso__census_workers') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
    where a.level <> 'institutional'
),

-- Private households by a woman's ownership of the house or land.
census_female_property as (
    select
        'nso-nphc-2021'                              as dataset_id,
        'households_by_female_property'              as indicator_id,
        pl.place_id,
        date '2021-11-25'                            as period_start,
        date '2021-11-25'                            as period_end,
        'instant'                                    as period_type,
        cast(a.households as double)                 as value_numeric,
        cast(null as varchar)                        as value_text,
        'households'                                 as unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'female_property', member_id := a.member_id)]
                                                     as dimensions
    from {{ ref('stg_nso__census_female_property') }} a
    inner join {{ ref('stg_nso__census_places') }} pl
        on pl.level = a.level
       and coalesce(pl.district_name, '~') = coalesce(a.district_name, '~')
       and coalesce(pl.base_name, '~') = coalesce(a.base_name, '~')
       and coalesce(pl.unit_type, '~') = coalesce(a.unit_type, '~')
),

/* ---------------------------------------------------- public finance */

/*
  Federal grants allocated to local governments, from MoF's transfer books.

  status = 'allocation' and period_type = 'fiscal_year' (ADR-0011): these are
  decisions about a year that runs Shrawan 1 to the end of Ashadh, with dates
  taken from the cited np_fiscal_years seed, never computed.

  Seven figures per local government and year, on two flat dimensions:
  the total; each of the four grant types (which sum to it); and current and
  capital (which also sum to it). The equalization grant's three parts are
  nested inside it, not peers of the other grants, so they are not published
  here rather than published as a partition that double-counts.

  District, province and national figures are the sum of their local
  governments, through the P-code prefix. They are "federal grants to the local
  governments of this province", not grants to the province itself, which the
  book allocates separately and this table does not carry.
*/
mof_local_long as (
    select
        x.ocha_pcode,
        fy.period_start,
        fy.period_end,
        k.grant_type,
        k.expenditure_class,
        case
            when k.grant_type = 'all'           and k.expenditure_class = 'all'     then s.total
            when k.grant_type = 'equalization'                                       then s.equalization_total
            when k.grant_type = 'conditional'                                        then s.conditional_total
            when k.grant_type = 'special'                                            then s.special_total
            when k.grant_type = 'complementary'                                      then s.complementary_capital
            when k.expenditure_class = 'current'                                     then s.total_current
            when k.expenditure_class = 'capital'                                     then s.total_capital
        end as amount
    from {{ ref('stg_mof__local_transfers') }} s
    inner join {{ ref('mof_budget_code_crosswalk') }} x using (budget_code)
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    cross join (
        values
            ('all', 'all'),
            ('equalization', 'all'), ('conditional', 'all'),
            ('special', 'all'), ('complementary', 'all'),
            ('all', 'current'), ('all', 'capital')
    ) k(grant_type, expenditure_class)
),

mof_rolled as (
    -- Each local unit's figure counted once at its own level and once at each
    -- ancestor: district (first 6 characters of the P-code), province (4) and
    -- country (NP).
    select l.ocha_pcode as pcode, l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
    union all
    select left(l.ocha_pcode, 6), l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
    union all
    select left(l.ocha_pcode, 4), l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
    union all
    select 'NP', l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
),

mof_transfers as (
    select
        'mof-intergovernmental-transfers'          as dataset_id,
        'federal_transfers_to_local_governments'   as indicator_id,
        pi.place_id,
        r.period_start,
        r.period_end,
        'fiscal_year'                              as period_type,
        cast(sum(r.amount) as double)              as value_numeric,
        cast(null as varchar)                      as value_text,
        'npr_current'                              as unit_id,
        'allocation'                               as status,
        [
            struct_pack(dimension_id := 'expenditure_class', member_id := r.expenditure_class),
            struct_pack(dimension_id := 'grant_type',        member_id := r.grant_type)
        ]                                          as dimensions
    from mof_rolled r
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
    group by pi.place_id, r.period_start, r.period_end, r.grant_type, r.expenditure_class
),

/*
  FCGO: the same flow as mof_transfers, as it actually happened. The federal
  ledger's release (निकासा) to each local government is status 'actual' in
  its own dataset (ADR-0011), so allocation and release sit side by side and
  are told apart by status, never summed. The ledger carries one amount per
  local government with no grant-type split, so it is published only at
  grant_type = all, expenditure_class = all: the member the allocation's own
  total uses, which is what lets the two be set against each other.
*/
fcgo_local as (
    select x.ocha_pcode, fy.period_start, fy.period_end, s.released as amount
    from {{ ref('stg_fcgo__local_releases') }} s
    inner join {{ ref('mof_budget_code_crosswalk') }} x using (budget_code)
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
),

fcgo_rolled as (
    select ocha_pcode as pcode, period_start, period_end, amount from fcgo_local
    union all
    select left(ocha_pcode, 6), period_start, period_end, amount from fcgo_local
    union all
    select left(ocha_pcode, 4), period_start, period_end, amount from fcgo_local
    union all
    select 'NP', period_start, period_end, amount from fcgo_local
),

fcgo_releases as (
    select
        'fcgo-consolidated-financial-statements'   as dataset_id,
        'federal_transfers_to_local_governments'   as indicator_id,
        pi.place_id,
        r.period_start,
        r.period_end,
        'fiscal_year'                              as period_type,
        cast(sum(r.amount) as double)              as value_numeric,
        cast(null as varchar)                      as value_text,
        'npr_current'                              as unit_id,
        'actual'                                   as status,
        [
            struct_pack(dimension_id := 'expenditure_class', member_id := 'all'),
            struct_pack(dimension_id := 'grant_type',        member_id := 'all')
        ]                                          as dimensions
    from fcgo_rolled r
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
    group by pi.place_id, r.period_start, r.period_end
),

/*
  What local governments themselves spent: total expenditure from their own
  consolidated-fund accounts (FCGO schedule 4.1), which draws on own revenue,
  revenue sharing, and federal and province grants together. Status 'actual'.

  Rows carry a serial, not a code, so they reach the spine through
  fcgo_local_account_crosswalk (serial -> MoF code) and then the same MoF
  crosswalk as releases. Both joins are inner; assert_fcgo_local_accounts_
  reconcile counts schedule rows against observations so a row that fails
  either join fails the build rather than vanishing.

  Rolled up like releases: district, province and national figures are sums
  of their local governments and include no province or federal spending.
  No dimensions -- the schedule has one expenditure figure per unit, with no
  split by current and capital.
*/
fcgo_accounts_local as (
    select m.ocha_pcode, fy.period_start, fy.period_end, s.total_expenditure as amount
    from {{ ref('stg_fcgo__local_accounts') }} s
    inner join {{ ref('fcgo_local_account_crosswalk') }} x
        on x.fiscal_year = s.fiscal_year and x.serial = s.serial
    inner join {{ ref('mof_budget_code_crosswalk') }} m on m.budget_code = x.budget_code
    inner join {{ ref('np_fiscal_years') }} fy on fy.fiscal_year = s.fiscal_year
),

fcgo_accounts_rolled as (
    select ocha_pcode as pcode, period_start, period_end, amount from fcgo_accounts_local
    union all
    select left(ocha_pcode, 6), period_start, period_end, amount from fcgo_accounts_local
    union all
    select left(ocha_pcode, 4), period_start, period_end, amount from fcgo_accounts_local
    union all
    select 'NP', period_start, period_end, amount from fcgo_accounts_local
),

fcgo_local_expenditure as (
    select
        'fcgo-consolidated-financial-statements'   as dataset_id,
        'local_government_expenditure'             as indicator_id,
        pi.place_id,
        r.period_start,
        r.period_end,
        'fiscal_year'                              as period_type,
        -- The schedule reports rupees and paisa. Summing binary doubles in
        -- parallel generated spurious revisions of less than one paisa.
        cast(sum(cast(r.amount as decimal(20, 2))) as double) as value_numeric,
        cast(null as varchar)                      as value_text,
        'npr_current'                              as unit_id,
        'actual'                                   as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from fcgo_accounts_rolled r
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
    group by pi.place_id, r.period_start, r.period_end
),

/* -------------------------------------------------------------- elections */

/*
  House of Representatives results, 2082 BS (2026).

  National only, dimensioned by party -- no constituency-level place, no
  crosswalk, the same shape as the economy series above except that every
  observation carries a dimension where economy's carry none.

  Three indicators, not one, because FPTP seats and PR votes answer different
  questions and are not interchangeable: fptp_seats_won is a seat count from
  a completed count (validated at ingestion to sum to 165); pr_votes_received
  and pr_vote_share_pct describe the proportional ballot, which is a vote
  count, not the seat allocation Nepal's PR formula would produce from it --
  see ingestion/sources/ecn_hor.py for why that formula is not reimplemented
  here.
*/
election_hor_2026 as (
    select
        'ecn-hor-2026'                              as dataset_id,
        case s.result_type
            when 'fptp_seats'       then 'hor_fptp_seats_won'
            when 'pr_votes'         then 'hor_pr_votes_received'
            when 'pr_vote_share_pct' then 'hor_pr_vote_share_pct'
        end                                          as indicator_id,
        c.place_id,
        date '2026-03-05'                           as period_start,
        date '2026-03-05'                           as period_end,
        'instant'                                   as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        case s.result_type
            when 'fptp_seats' then 'count'
            when 'pr_votes'   then 'count'
            else 'percent'
        end                                          as unit_id,
        'actual'                                    as status,
        [struct_pack(dimension_id := 'party', member_id := s.party_id)] as dimensions
    from {{ ref('stg_ecn__hor_2026') }} s
    cross join (
        select place_id from {{ ref('int_places') }} where place_type = 'country'
    ) c
),

/*
  Constituency results. Two indicators, both keyed to the seat's place and the
  party dimension:

  - votes per party. Independents are one member, summed in the connector --
    several can stand in one seat, and their individual totals would identify
    them.
  - the elected member, as value_text: the name ECN publishes, in Devanagari,
    never romanised. Only the winner has a row; ADR-0010 is why a name is here
    at all and why no other candidate's is.
*/
election_hor_2026_constituencies as (
    select
        'ecn-hor-2026'                              as dataset_id,
        k.indicator_id,
        p.place_id,
        date '2026-03-05'                           as period_start,
        date '2026-03-05'                           as period_end,
        'instant'                                   as period_type,
        case k.indicator_id when 'hor_fptp_votes_received' then s.votes end
                                                     as value_numeric,
        case k.indicator_id when 'hor_fptp_elected_member' then s.member_name_ne end
                                                     as value_text,
        case k.indicator_id when 'hor_fptp_votes_received' then 'count' else 'name' end
                                                     as unit_id,
        'actual'                                    as status,
        [struct_pack(dimension_id := 'party', member_id := s.party_id)] as dimensions
    from {{ ref('stg_ecn__hor_2026_constituencies') }} s
    inner join {{ ref('ecn_district_crosswalk') }} x using (ecn_district_id)
    inner join {{ ref('int_places') }} p
        on p.place_id = {{ derive_place_id("'electoral_constituency'", "x.ocha_pcode || ':hor-fptp:' || s.constituency_no") }}
    cross join (
        values ('hor_fptp_votes_received'), ('hor_fptp_elected_member')
    ) k(indicator_id)
    where k.indicator_id = 'hor_fptp_votes_received' or s.elected
),

/*
  NSO's poverty estimates for the survey year, July 2022 to June 2023. The
  dates are the survey's own, not the fiscal year's, which starts mid-month.
  Every figure is an estimate; observation_intervals says how firm it is.
*/
poverty_estimates as (
    select
        'nso-poverty-2023'                           as dataset_id,
        indicator_id,
        place_id,
        date '2022-07-01'                            as period_start,
        date '2023-06-30'                            as period_end,
        'multi_year'                                 as period_type,
        value_numeric,
        cast(null as varchar)                        as value_text,
        unit_id,
        'estimate'                                   as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from {{ ref('int_poverty_estimates') }}
),

/*
  WFP's retail food prices. WFP dates a month's price the 15th; the figure is
  for the month, so that is the period. The unit is the food's own.
*/
food_prices as (
    select
        'wfp-food-prices'                            as dataset_id,
        'retail_food_price'                          as indicator_id,
        p.place_id,
        s.month_start                                as period_start,
        last_day(s.month_start)                      as period_end,
        'month'                                      as period_type,
        s.price_npr                                  as value_numeric,
        cast(null as varchar)                        as value_text,
        s.unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'food', member_id := s.food_id)] as dimensions
    from {{ ref('stg_wfp__food_prices') }} s
    inner join {{ ref('int_place_identifiers') }} p
        on p.id_system = 'wfp_market' and p.id_value = cast(s.wfp_market_id as varchar)
),

/*
  Registered health facilities, one set per dated reading of the registry. The
  period is the day the list was read: it is a standing register, with no
  reference date of its own.
*/
health_facilities as (
    select
        'mohp-nhfr'                                  as dataset_id,
        'health_facilities'                          as indicator_id,
        place_id,
        recorded_on                                  as period_start,
        recorded_on                                  as period_end,
        'instant'                                    as period_type,
        cast(facilities as double)                   as value_numeric,
        cast(null as varchar)                        as value_text,
        'count'                                      as unit_id,
        'actual'                                     as status,
        [
            struct_pack(dimension_id := 'facility_type', member_id := facility_type),
            struct_pack(dimension_id := 'operator', member_id := operator)
        ]                                            as dimensions
    from {{ ref('int_health_facilities') }}
),

/*
  Disaster records from the BIPAD portal. Districts and above by year; local
  governments as one total for 2018 to 2022 (ADR-0018).
*/
disaster_records as (
    select
        'bipad-incidents'                            as dataset_id,
        indicator_id,
        place_id,
        period_start,
        period_end,
        period_type,
        value_numeric,
        cast(null as varchar)                        as value_text,
        unit_id,
        'actual'                                     as status,
        [struct_pack(dimension_id := 'hazard', member_id := hazard)] as dimensions
    from {{ ref('int_disaster_records') }}
),

/*
  WFP's rainfall averages of the CHIRPS grid. Estimates: satellite images
  corrected with rain gauges, not a gauge's own reading. The monsoon is a
  'season', four months of a year, so no total for part of a year is ever
  labelled with the year alone.
*/
rainfall as (
    select
        'wfp-rainfall-npl'                           as dataset_id,
        indicator_id,
        place_id,
        period_start,
        period_end,
        period_type,
        value_numeric,
        cast(null as varchar)                        as value_text,
        'millimetres'                                as unit_id,
        'estimate'                                   as status,
        case when calendar_month is null
            then cast([] as struct(dimension_id varchar, member_id varchar)[])
            else [struct_pack(dimension_id := 'calendar_month', member_id := calendar_month)]
        end                                          as dimensions
    from {{ ref('int_rainfall') }}
),

unioned as (
    select * from population_shaped
    union all by name
    select * from economy
    union all by name
    select * from nrb_provincial_gdp
    union all by name
    select * from nrb_cpi
    union all by name
    select * from nrb_foreign_trade
    union all by name
    select * from adb_kidb
    union all by name
    select * from election_hor_2026
    union all by name
    select * from election_hor_2026_constituencies
    union all by name
    select * from census_population_shaped
    union all by name
    select * from census_households
    union all by name
    select * from census_literacy_shaped
    union all by name
    select * from census_literacy_national
    union all by name
    select * from census_literacy_composition
    union all by name
    select * from census_literacy_composition_national
    union all by name
    select * from census_household_amenities
    union all by name
    select * from census_housing_quality
    union all by name
    select * from census_household_size
    union all by name
    select * from census_household_facilities
    union all by name
    select * from census_absent_population
    union all by name
    select * from census_absent_characteristics
    union all by name
    select * from census_age_sex
    union all by name
    select * from census_person_characteristics
    union all by name
    select * from census_religion
    union all by name
    select * from census_population_groups
    union all by name
    select * from census_workers
    union all by name
    select * from census_female_property
    union all by name
    select * from mof_transfers
    union all by name
    select * from fcgo_releases
    union all by name
    select * from fcgo_local_expenditure
    union all by name
    select * from poverty_estimates
    union all by name
    select * from food_prices
    union all by name
    select * from health_facilities
    union all by name
    select * from disaster_records
    union all by name
    select * from rainfall
),

keyed as (
    select
        *,
        -- Fingerprint the dimension set. Sorting first means the key does not
        -- depend on the order a source happened to emit members in.
        case
            when len(dimensions) = 0 then 'none'
            else list_aggregate(
                list_sort(
                    list_transform(dimensions, lambda d: d.dimension_id || '=' || d.member_id)
                ),
                'string_agg', '|'
            )
        end as dimension_key
    from unioned
)

select
    -- Deterministic surrogate: the natural key hashed. Reproducible across
    -- builds with no sequence, which matters because the warehouse is rebuilt
    -- from scratch every run.
    'obs_' || substr(
        md5(
            dataset_id || '|' || indicator_id || '|' || coalesce(place_id, '~') || '|' ||
            cast(period_start as varchar) || '|' || cast(period_end as varchar) || '|' ||
            dimension_key
        ), 1, 16
    )                            as observation_id,

    dataset_id,
    indicator_id,
    place_id,
    period_start,
    period_end,
    period_type,
    value_numeric,
    value_text,
    unit_id,
    status,
    dimension_key,
    dimensions

from keyed
