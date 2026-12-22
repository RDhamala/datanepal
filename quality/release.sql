-- One self-contained, rebuildable DuckDB per export. Source tables are
-- temporary views over Parquet. None of the durable tables use file paths.
create table data_release (
    release_id varchar primary key,
    generated_at varchar not null,
    code_fingerprint varchar not null
);
create table dataset_edition (
    dataset_id varchar primary key,
    release_id varchar not null references data_release(release_id),
    publisher_org_id varchar not null,
    source_url varchar not null,
    licence_id varchar not null,
    retrieved date,
    vintage varchar
);
create table point_lineage (
    observation_id varchar primary key,
    revision integer not null check (revision > 0),
    dataset_id varchar not null references dataset_edition(dataset_id),
    indicator_id varchar not null,
    place_id varchar,
    period_start date not null,
    period_end date not null,
    period_type varchar not null,
    dimension_key varchar not null,
    unit_id varchar not null,
    status varchar not null,
    check (period_end >= period_start)
);
