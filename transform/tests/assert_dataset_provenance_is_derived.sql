/*
  Every upstream dataset has a derived retrieval date and coverage span.

  Both come from int_dataset_provenance rather than the catalog, so the failure
  to fear is a source that int_dataset_provenance does not know about: a new
  connector whose raw schema is missing from its raw_schemas map, or a dataset
  with no successful dlt load. Either would publish with no retrieval date.

  Written against the intermediate model, not the `datasets` mart, on purpose:
  that mart shares its name with a seed, and a generic test declared on it
  compiles to the seed instead (checked 2026-12-16; dbt 1.9).
*/

select
    d.dataset_id,
    p.retrieved,
    p.time_coverage
from {{ ref('datasets') }} d
left join {{ ref('int_dataset_provenance') }} p using (dataset_id)
where d.dataset_id <> 'datanepal-internal'
  and (
      p.retrieved is null
      or p.time_coverage is null
      or p.retrieved > current_date
  )
