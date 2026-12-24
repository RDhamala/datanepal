{{ config(severity = 'error', error_if = '>0') }}

/*
  Every place a Flash I annex names must resolve, and every annex table of
  every edition must reach all 753 local governments, each once.

  The annexes carry no codes, so this join runs on names, and a name that fails
  to match does not error: its school counts would simply vanish, and a local
  government page would say nothing about schools rather than "we failed to
  load this". If CEHRD respells a place we have no entry for, this fails.
*/

with unresolved as (
    select
        f.edition, f.annex_table, f.row_level, f.district_name, f.local_name,
        'Flash I place did not resolve to a canonical place' as problem
    from (
        select distinct edition, annex_table, row_level, province_name, district_name,
                        local_name, base_name, unit_type
        from {{ ref('stg_cehrd__flash_figures') }}
    ) f
    left join {{ ref('int_cehrd_flash_places') }} p
        on p.row_level = f.row_level
       and p.province_name = f.province_name
       and coalesce(p.district_name, '~') = coalesce(f.district_name, '~')
       and coalesce(p.base_name, '~') = coalesce(f.base_name, '~')
       and coalesce(p.unit_type, '~') = coalesce(f.unit_type, '~')
    where p.place_id is null
),

coverage as (
    select f.edition, f.annex_table, count(distinct p.place_id) as places, count(*) as rows_
    from (
        select distinct edition, annex_table, row_index, province_name, district_name,
                        base_name, unit_type
        from {{ ref('stg_cehrd__flash_figures') }}
        where row_level = 'local'
    ) f
    inner join {{ ref('int_cehrd_flash_places') }} p
        on p.row_level = 'local'
       and p.province_name = f.province_name
       and p.district_name = f.district_name
       and p.base_name = f.base_name
       and p.unit_type = f.unit_type
    group by all
)

select edition, annex_table, row_level, district_name, local_name, problem from unresolved

union all

select edition, annex_table, 'local', null, null,
       format('{} rows reach {} local governments, expected 753 each', rows_, places)
from coverage
where places <> 753 or rows_ <> 753
