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

with census_age_sex as (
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
)

select * from census_age_sex
union all by name
select * from census_person_characteristics
union all by name
select * from census_religion
union all by name
select * from census_population_groups
