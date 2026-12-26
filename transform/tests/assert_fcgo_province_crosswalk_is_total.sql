{{ config(severity = 'error', error_if = '>0') }}

/*
  Annex 2.7's province columns reach the spine through
  fcgo_province_crosswalk. A crosswalk that is not 1:1 and total drops or
  doubles a province's spending without an error.

  - every column the table carries has a row, and every row a column;
  - no column or P-code is mapped twice;
  - every P-code is a current province of the spine;
  - exactly 7 rows.
*/

with x as (select * from {{ ref('fcgo_province_crosswalk') }}),
cols as (select distinct province_column from {{ ref('stg_fcgo__province_functions') }}),
spine as (
    select source_pcode from {{ ref('int_places') }}
    where place_type = 'province' and not is_historical
)

select cast(c.province_column as varchar) as key, 'column has no crosswalk row' as problem
from cols c left join x using (province_column)
where x.province_column is null

union all
select cast(x.province_column as varchar), 'crosswalk row for a column the table does not carry'
from x left join cols c using (province_column)
where c.province_column is null

union all
select ocha_pcode, 'P-code mapped from more than one column'
from x group by ocha_pcode having count(*) > 1

union all
select x.ocha_pcode, 'not a current province of the spine'
from x left join spine s on s.source_pcode = x.ocha_pcode
where s.source_pcode is null

union all
select 'total', 'expected 7 rows, found ' || count(*)
from x having count(*) <> 7
