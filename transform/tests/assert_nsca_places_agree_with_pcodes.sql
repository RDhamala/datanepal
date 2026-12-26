{{ config(severity = 'error', error_if = '>0') }}

/*
  Every row of NSO's agriculture census tables resolves by name to exactly one
  current place, and to the same place as the P-code its extract carries.

  The P-codes were attached by hand during transcription and the name match is
  built from NSO's own printed names, so neither is trusted alone: a row that
  fails to resolve, or that the two routes send to different places, is a
  separate failure. Totality is checked against the source's known shape too:
  Nepal, 7 provinces and 77 districts in table 1, 753 local governments in M1
  and M2.
*/

with rows_ as (
    select 'national report' as source_table, ocha_pcode, area
    from {{ ref('stg_nso_estimates__agriculture_2021_22') }}
    union all
    select 'technical report', ocha_pcode, area
    from {{ ref('stg_nso_estimates__agriculture_local_2021_22') }}
),

joined as (
    select r.*, n.place_id as by_name, p.place_id as by_pcode
    from rows_ r
    left join {{ ref('int_nsca_places') }} n using (source_table, ocha_pcode)
    left join {{ ref('int_places') }} p
        on p.source_pcode = r.ocha_pcode and {{ place_is_current('p') }}
),

shape as (
    select source_table, count(distinct by_name) as places
    from joined group by 1
)

select source_table, area, 'did not resolve by name' as problem
from joined where by_name is null
union all
select source_table, area, 'name and P-code reach different places'
from joined where by_name is distinct from by_pcode
union all
select source_table, null, format('reaches {} places', places)
from shape
where places <> case source_table when 'national report' then 85 else 753 end
