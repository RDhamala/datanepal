-- Compare the export to its own ledger, never to a fresh live API.
with chains as (
    select observation_id, count(*) as n,
           count(*) filter (where is_current) as active_rows,
           max(revision) filter (where is_current) as active_revision,
           min(revision) as first_revision, max(revision) as last_revision,
           count(distinct revision) as revisions
    from ledger group by observation_id
)
select observation_id, 'invalid revision chain' as problem from chains
where active_rows <> 1 or active_revision <> last_revision
   or first_revision <> 1 or last_revision <> n or revisions <> n
union all
select h.observation_id, 'missing from export'
from ledger h left join observations o on h.observation_id = o.observation_id
where h.is_current and o.observation_id is null and not exists (
    select 1 from withdrawals w
    where w.dataset_id = h.dataset_id and w.indicator_id = h.indicator_id
      and (w.period_start is null or w.period_start = h.period_start)
)
union all
select o.observation_id, 'current revision does not match'
from observations o
left join ledger h on o.observation_id = h.observation_id and h.is_current
where h.observation_id is null
   or o.dataset_id is distinct from h.dataset_id
   or o.indicator_id is distinct from h.indicator_id
   or o.place_id is distinct from h.place_id
   or o.period_start is distinct from h.period_start
   or o.period_end is distinct from h.period_end
   or o.period_type is distinct from h.period_type
   or o.unit_id is distinct from h.unit_id
   or o.dimension_key is distinct from h.dimension_key
   or o.status is distinct from h.status
   or o.value_text is distinct from h.value_text
   or (o.value_numeric is null) <> (h.value_numeric is null)
   or abs(o.value_numeric - h.value_numeric) >
      1e-12 * greatest(abs(o.value_numeric), abs(h.value_numeric))
union all
select o.observation_id, 'unknown place'
from observations o left join places p on p.place_id = o.place_id
where o.place_id is not null and p.place_id is null
