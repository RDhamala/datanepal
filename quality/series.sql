-- One rule selects one defensible slice. A catalog default alone is never
-- sufficient. Keep rules even when an edition has no observations for them.
create table series_rule (
    series_id varchar primary key,
    indicator_id varchar not null,
    dataset_id varchar not null,
    unit_id varchar not null,
    period_type varchar not null check (period_type in ('instant','year','fiscal_year')),
    dimension_key varchar not null,
    min_level integer not null,
    max_level integer not null,
    universe varchar not null,
    priority integer not null check (priority > 0),
    check (0 <= min_level and min_level <= max_level and max_level <= 3)
);
insert into series_rule select * from rule_file;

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
        when l.period_type = 'year'
             and l.period_start = make_date(year(l.period_start), 1, 1)
             and l.period_end = make_date(year(l.period_start), 12, 31)
            then cast(year(l.period_start) as varchar)
        when l.period_type = 'fiscal_year' then
            'FY ' || f.fiscal_year || ' (' || strftime(l.period_start, '%Y')
            || '/' || strftime(l.period_end, '%y') || ')'
    end
from point_lineage l
join series_rule r using (indicator_id, dataset_id, dimension_key, unit_id, period_type)
left join fiscal_file f on l.period_start = f.period_start and l.period_end = f.period_end;

-- The key rejects two sources or rows accidentally matching one series
-- period. A second uniqueness constraint also rejects overlapping rules.
create table series_point (
    series_id varchar references series_rule(series_id),
    place_id varchar,
    admin_level integer not null,
    period_start date,
    period_end date,
    observation_id varchar unique not null references point_lineage(observation_id),
    amount double check (isfinite(amount)),
    status varchar not null,
    primary key (series_id, place_id, period_start, period_end)
);
insert into series_point
select r.series_id, l.place_id, p.admin_level, l.period_start, l.period_end,
       l.observation_id,
       case when l.status in ('actual','estimate','provisional','projection')
            then o.value_numeric end,
       l.status
from point_lineage l
join observations o on o.observation_id = l.observation_id
join places p on p.place_id = l.place_id
join series_rule r on r.indicator_id = l.indicator_id and r.dataset_id = l.dataset_id
    and r.dimension_key = l.dimension_key and r.unit_id = l.unit_id
    and r.period_type = l.period_type and p.admin_level between r.min_level and r.max_level;

-- Revisions describe corrections to one point. Only distinct observation
-- periods can be neighbours. Break changes at gaps and status transitions.
create view series_history as
with points as (
    select s.*, r.indicator_id, r.dataset_id, r.unit_id, r.universe, r.priority,
           l.revision, t.period_type, t.period_label, e.release_id, e.publisher_org_id,
           e.source_url, e.licence_id, e.vintage,
           lag(s.amount) over w as prior_amount,
           lag(s.status) over w as prior_status,
           lag(s.period_end) over w as prior_end
    from series_point s
    join series_rule r on r.series_id = s.series_id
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
qualify row_number() over (
    partition by indicator_id, place_id
    order by priority, period_end desc, period_start desc, series_id
) = 1;

create view indicator_coverage as
select indicator_id, series_id, admin_level, status,
       count(distinct place_id) as place_count, count(*) as point_count,
       min(period_start) as earliest_start, max(period_end) as latest_end
from series_history where amount is not null
group by indicator_id, series_id, admin_level, status;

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
