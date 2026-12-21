{{ config(
    severity = var('vanished_observations_severity', 'error'),
    error_if = '>0',
) }}

/*
  Every observation the platform currently publishes must still be produced
  by this build, unless it is withdrawn on purpose.

  Revision history (history/observation_history.parquet) folds value
  changes, but nothing noticed an observation that simply stopped arriving.
  On 2026-12-17 the World Bank API began returning Nepal's CPI inflation only
  to 2016: nine published years would have dropped off the site on the next
  refresh, with every row count, shape guard and reconciliation still green,
  because the connector's floors (10 rows per indicator, 30 on average) were
  built to catch a series going to zero, not one losing its recent end.
  That is the partial load CLAUDE.md warns about, and it is checkable only
  against what was published before -- which is exactly what the history
  holds.

  So: any current history row whose observation_id this build does not
  produce fails, grouped by dataset and indicator. An observation that
  should go -- a source withdrew a year, an indicator is retired -- is
  listed in the expected_withdrawals seed with a reason.

  A seed row with a period_start waives only the observations starting on
  that date. It used to be (dataset, indicator) or nothing, so withdrawing
  one year of a series waived every year of it: had CPI's 2016 been listed,
  losing 2017-2025 the next month would have passed here unseen.

  An error by default, which is what the monthly refresh runs: a refresh
  that would silently drop data must not publish. CI sets
  vanished_observations_severity to warn, because CI ingests every source
  live and an upstream outage there is not the pull request's fault; the
  warning still names what is missing.

  Read relative to transform/, where Make and both workflows run dbt.
*/

with history as (
    select observation_id, dataset_id, indicator_id, period_start
    from read_parquet('../history/observation_history.parquet')
    where is_current
),
withdrawn as (
    select dataset_id, indicator_id, period_start from {{ ref('expected_withdrawals') }}
)

select
    h.dataset_id || ' ' || h.indicator_id                       as key,
    count(*) || ' published observations missing from this build, '
        || min(h.period_start) || ' to ' || max(h.period_start) as problem
from history h
left join {{ ref('observations') }} o using (observation_id)
where o.observation_id is null
  and not exists (
      select 1 from withdrawn w
      where w.dataset_id = h.dataset_id and w.indicator_id = h.indicator_id
        and (w.period_start is null or w.period_start = h.period_start)
  )
group by h.dataset_id, h.indicator_id
