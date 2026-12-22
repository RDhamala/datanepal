-- Before the fold, reject a change the revision classifier cannot record.
-- Unit and period type are absent from observation_id. A unit change with
-- an unchanged number would otherwise silently inherit the old revision.
-- Missing observations are handled separately by the withdrawal test.
with ledger as (
    select *
    from read_parquet('../history/observation_history.parquet')
),
broken as (
    select observation_id
    from ledger
    group by observation_id
    having count(*) filter (where is_current) <> 1
        or count(distinct revision) <> count(*)
        or min(revision) <> 1 or max(revision) <> count(*)
        or max(revision) filter (where is_current) <> max(revision)
        or count(*) filter (
            where is_current is distinct from (superseded_at is null)
        ) > 0
)
select observation_id, 'invalid revision chain' as problem from broken
union all
select o.observation_id, 'unit or period type changed under an existing ID'
from {{ ref('observations') }} o
join ledger h using (observation_id)
where h.is_current and (
    o.unit_id is distinct from h.unit_id
    or o.period_type is distinct from h.period_type
)
