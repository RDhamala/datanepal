-- One rule selects one defensible slice. A catalog default alone is never
-- sufficient. Keep rules even when an edition has no observations for them.
create table series_rule (
    series_id varchar primary key,
    indicator_id varchar not null,
    dataset_id varchar not null,
    unit_id varchar not null,
    period_type varchar not null check (period_type in ('instant','month','year','fiscal_year','season','multi_year')),
    dimension_key varchar not null,
    min_level integer,
    max_level integer,
    universe varchar not null,
    priority integer not null check (priority > 0),
    check (case when universe in ('constituency','market') then min_level is null and max_level is null
                else min_level is not null and max_level is not null
                     and 0 <= min_level and min_level <= max_level and max_level <= 3 end)
);
insert into series_rule select * from rule_file;

-- A breakdown is a set of independently selectable series. Match the entire
-- dimension key, including sex=all for person tables. Do not sum the categories
-- or substitute a subgroup for the source table's own total.
create table breakdown_rule as
select * from (values
    ('households_by_drinking_water','drinking_water_source','households','private_households'),
    ('households_by_cooking_fuel','cooking_fuel','households','private_households'),
    ('households_by_lighting','lighting_source','households','private_households'),
    ('households_by_toilet','toilet_type','households','private_households'),
    ('households_by_facility','household_facility','households','private_households'),
    ('households_by_house_ownership','house_ownership','households','private_households'),
    ('households_by_wall_material','outer_wall_material','households','private_households'),
    ('households_by_roof_material','roof_material','households','private_households'),
    ('households_by_size','household_size','households','household_size_table'),
    ('population_by_disability','disability','persons','disability_table'),
    ('population_by_religion','religion','persons','resident_population'),
    ('population_by_mother_tongue','mother_tongue','persons','resident_population'),
    ('population_by_caste_ethnicity','caste_ethnicity','persons','resident_population'),
    ('population_by_education_level','education_level','persons','education_table_18'),
    ('population_by_economic_activity','economic_activity','persons','ages_10_plus'),
    ('population_by_industry','industry','persons','worked_in_year'),
    ('population_by_employment_status','employment_status','persons','worked_in_year'),
    ('households_by_female_property','female_property','households','private_households'),
    ('absent_population_by_country','absence_country','persons','absent_abroad'),
    ('absent_population_by_reason','absence_reason','persons','absent_abroad'),
    ('hor_fptp_seats_won','party','count','direct_seats'),
    ('hor_pr_votes_received','party','count','proportional_votes'),
    ('hor_pr_vote_share_pct','party','percent','proportional_votes'),
    ('hor_fptp_votes_received','party','count','constituency'),
    ('hor_fptp_elected_member','party','name','constituency'),
    -- Foods are separate prices, never parts of a total. The unit goes with the food.
    ('retail_food_price','food','npr_per_kg','market'),
    ('retail_food_price','food','npr_per_litre','market'),
    ('retail_food_price','food','npr_per_dozen','market'),
    ('retail_food_price','food','npr_each','market')
) t(indicator_id, axis, unit_id, universe);

create table series_member as
with slices as (
    select distinct b.*, l.dataset_id, l.dimension_key,
           split_part(split_part(l.dimension_key, '|', 1), '=', 2) as member_id
    from point_lineage l
    join breakdown_rule b using (indicator_id, unit_id)
    where l.period_type = case when b.axis = 'food' then 'month' else 'instant' end
      and l.dataset_id = case b.axis when 'party' then 'ecn-hor-2026'
                                     when 'food' then 'wfp-food-prices'
                                     else 'nso-nphc-2021' end
)
select indicator_id || ':' || member_id as series_id, *,
       case when member_id = 'all' then 'total'
            when axis = 'household_facility' then 'overlapping'
            when unit_id = 'name' then 'winner'
            when axis = 'party' then 'party'
            when axis = 'food' then 'item'
            else 'category' end as member_role
from slices
where member_id <> '' and dimension_key = axis || '=' || member_id ||
      case when unit_id = 'persons' then '|sex=all' else '' end;

insert into series_rule
select series_id, indicator_id, dataset_id, unit_id,
       case when axis = 'food' then 'month' else 'instant' end, dimension_key,
       case when universe in ('constituency','market') then null else 0 end,
       case when universe in ('constituency','market') then null when axis = 'party' then 0 else 3 end,
       universe, 1
from series_member;

create table period_registry (
    period_type varchar,
    period_start date,
    period_end date,
    period_label varchar not null,
    primary key (period_type, period_start, period_end)
);
-- No approximate mid-July join. An unrecognized fiscal interval must fail.
insert into period_registry
select distinct l.period_type, l.period_start, l.period_end,
    case
        when l.period_type = 'instant' and l.period_start = l.period_end
            then cast(l.period_start as varchar)
        when l.period_type = 'month' and l.period_start = date_trunc('month', l.period_start)
             and l.period_end = last_day(l.period_start)
            then strftime(l.period_start, '%Y-%m')
        when l.period_type = 'year'
             and l.period_start = make_date(year(l.period_start), 1, 1)
             and l.period_end = make_date(year(l.period_start), 12, 31)
            then cast(year(l.period_start) as varchar)
        when l.period_type = 'fiscal_year' then
            'FY ' || f.fiscal_year || ' (' || strftime(l.period_start, '%Y')
            || '/' || strftime(l.period_end, '%y') || ')'
        -- A survey's own twelve months, such as July 2022 to June 2023.
        when l.period_type = 'multi_year' and year(l.period_end) = year(l.period_start) + 1
            then strftime(l.period_start, '%Y') || '/' || strftime(l.period_end, '%y')
        -- An average over whole calendar years, such as 1989 to 2018.
        when l.period_type = 'multi_year'
             and l.period_start = make_date(year(l.period_start), 1, 1)
             and l.period_end = make_date(year(l.period_end), 12, 31)
            then year(l.period_start) || '–' || year(l.period_end)
        -- Months of one year, such as June to September 2026.
        when l.period_type = 'season' and year(l.period_start) = year(l.period_end)
            then strftime(l.period_start, '%b') || '–' || strftime(l.period_end, '%b %Y')
    end
from point_lineage l
join series_rule r using (indicator_id, dataset_id, dimension_key, unit_id, period_type)
left join fiscal_file f on l.period_start = f.period_start and l.period_end = f.period_end;

-- The key rejects two sources or rows accidentally matching one series
-- period. A second uniqueness constraint also rejects overlapping rules.
create table series_point (
    series_id varchar references series_rule(series_id),
    place_id varchar,
    admin_level integer,
    place_type varchar not null,
    value_text varchar,
    period_start date,
    period_end date,
    observation_id varchar unique not null references point_lineage(observation_id),
    amount double check (isfinite(amount)),
    status varchar not null,
    primary key (series_id, place_id, period_start, period_end)
);
insert into series_point
select r.series_id, l.place_id, p.admin_level, p.place_type,
       case when l.status = 'actual' and r.unit_id = 'name' then o.value_text end,
       l.period_start, l.period_end,
       l.observation_id,
       case when r.unit_id = 'name' then null
            when r.series_id = 'transfer_allocation' and l.status <> 'allocation' then null
            when r.series_id = 'transfer_release' and l.status <> 'actual' then null
            when l.status in ('actual','estimate','provisional','projection')
            then o.value_numeric
            when r.series_id = 'transfer_allocation' and l.status = 'allocation'
            then o.value_numeric end,
       l.status
from point_lineage l
join observations o on o.observation_id = l.observation_id
join places p on p.place_id = l.place_id
join series_rule r on r.indicator_id = l.indicator_id and r.dataset_id = l.dataset_id
    and r.dimension_key = l.dimension_key and r.unit_id = l.unit_id
    and r.period_type = l.period_type and (
        p.admin_level between r.min_level and r.max_level
        or (r.universe = 'constituency' and p.place_type = 'electoral_constituency')
        or (r.universe = 'market' and p.place_type = 'market')
    );

-- Revisions describe corrections to one point. Only distinct observation
-- periods can be neighbours. Break changes at gaps and status transitions.
create view series_history as
with points as (
    select s.*, r.indicator_id, r.dataset_id, r.unit_id, r.universe, r.priority,
           m.axis, m.member_id, m.member_role,
           l.revision, t.period_type, t.period_label, e.release_id, e.publisher_org_id,
           e.source_url, e.licence_id, e.vintage,
           lag(s.amount) over w as prior_amount,
           lag(s.status) over w as prior_status,
           lag(s.period_end) over w as prior_end
    from series_point s
    join series_rule r on r.series_id = s.series_id
    left join series_member m on m.series_id = s.series_id
    join point_lineage l on l.observation_id = s.observation_id
    join dataset_edition e on e.dataset_id = l.dataset_id
    join period_registry t on t.period_type = r.period_type
        and t.period_start = s.period_start and t.period_end = s.period_end
    window w as (partition by s.series_id, s.place_id order by s.period_start, s.period_end)
), comparable as (
    select * exclude (prior_amount, prior_status, prior_end),
           case when period_type in ('year','fiscal_year') and prior_end + 1 = period_start
                  and prior_status = status and amount is not null then prior_amount end
               as previous_amount
    from points
)
select *, amount - previous_amount as absolute_change,
       case when unit_id in ('percent','percent_gdp') then 'percentage_points'
            else unit_id end as change_unit,
       case when previous_amount > 0 then
            100.0 * (amount - previous_amount) / previous_amount end as relative_change_pct
from comparable;

-- Prefer the reviewed census series to later projections. Never substitute
-- a subgroup, or present a withheld current point as an earlier observation.
create view indicator_headline as
select * from series_history
where member_role is null or member_role in ('total','winner')
qualify row_number() over (
    partition by indicator_id, place_id
    order by priority, period_end desc, period_start desc, series_id
) = 1;

create view indicator_coverage as
select indicator_id, series_id, admin_level, place_type, status,
       count(distinct place_id) as place_count, count(*) as point_count,
       min(period_start) as earliest_start, max(period_end) as latest_end
from series_history where amount is not null or value_text is not null
group by indicator_id, series_id, admin_level, place_type, status;

-- A party breakdown has no single headline. Keep every published member
-- for the chosen date. The text and measure have separate columns.
create view indicator_breakdown as
select h.*, t.amount as table_total,
       case when t.amount > 0 then 100.0 * h.amount / t.amount end as share_of_total_pct,
       t.observation_id as denominator_id, t.revision as denominator_revision
from series_history h
left join series_history t
    on t.indicator_id = h.indicator_id and t.dataset_id = h.dataset_id
    and t.place_id = h.place_id and t.period_start = h.period_start
    and t.period_end = h.period_end and t.status = h.status and t.member_role = 'total'
where h.member_role in ('category','overlapping','party','winner');

-- Select a common reference period before taking differences. Passing a
-- different universe, duplicate ID or missing place returns no comparison.
create macro compare_latest(requested_series, requested_places) as table (
    with common_periods as (
        select h.period_start, h.period_end, h.status
        from series_point h
        where h.series_id = requested_series and h.amount is not null
          and list_contains(requested_places, h.place_id)
          and len(requested_places) between 2 and 4
        group by h.period_start, h.period_end, h.status
        having count(distinct h.place_id) = len(requested_places)
        order by h.period_end desc, h.period_start desc limit 1
    ), selected as (
        select h.*,
               list_position(requested_places, h.place_id) as position_in_request,
               first_value(h.amount) over (
                   order by list_position(requested_places, h.place_id)
               ) as baseline
        from series_history h
        join common_periods c using (period_start, period_end, status)
        where h.series_id = requested_series and list_contains(requested_places, h.place_id)
    )
    select *, amount - baseline as difference,
           case when baseline > 0 then 100.0 * (amount - baseline) / baseline end
               as difference_pct
    from selected order by position_in_request
);
