{{ config(severity = 'error', error_if = '>0') }}

/*
  Within one edition, row n of every annex table is the same place.

  CEHRD's tables list the same places in the same order (the connector checks
  each row's district), but spell some of them differently from one table to
  the next. Annex 12 showed what this guards against: its names had drifted
  out of step with its figures, so one local government's ratio sat beside
  another's name, and a name match alone would have published it there. Here
  every table's spelling for a row must resolve to the same place.
*/

with rows_ as (
    select distinct f.edition, f.annex_table, f.row_index, p.place_id
    from {{ ref('stg_cehrd__flash_figures') }} f
    inner join {{ ref('int_cehrd_flash_places') }} p
        on p.row_level = f.row_level
       and p.province_name = f.province_name
       and coalesce(p.district_name, '~') = coalesce(f.district_name, '~')
       and coalesce(p.base_name, '~') = coalesce(f.base_name, '~')
       and coalesce(p.unit_type, '~') = coalesce(f.unit_type, '~')
)

select edition, row_index, count(distinct place_id) as places, list(distinct annex_table) as tables
from rows_
group by edition, row_index
having count(distinct place_id) > 1
