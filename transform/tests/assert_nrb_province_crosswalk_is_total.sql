{{ config(severity = 'error', error_if = '>0') }}

/*
  The NRB workbook spells provinces its own way ("Madhes", "Bagamati",
  "Sudur Pashchim"), so its blocks reach the spine through
  nrb_province_crosswalk. A crosswalk that is not 1:1 and total drops or
  doubles a province's GDP without an error.

  - every block the workbook carries has a row, and every row a block;
  - no block or P-code is mapped twice;
  - every P-code is a current province of the spine, or NP for the
    workbook's national block;
  - exactly 8 rows: seven provinces and the national block.
*/

with x as (select * from {{ ref('nrb_province_crosswalk') }}),
blocks as (select distinct block from {{ ref('stg_nrb__provincial_gdp') }}),
spine as (
    select source_pcode from {{ ref('int_places') }}
    where place_type = 'province' and not is_historical
)

select b.block as key, 'workbook block has no crosswalk row' as problem
from blocks b left join x on x.nrb_block = b.block
where x.nrb_block is null

union all
select x.nrb_block, 'crosswalk row for a block the workbook does not carry'
from x left join blocks b on b.block = x.nrb_block
where b.block is null

union all
select nrb_block, 'block mapped more than once'
from x group by nrb_block having count(*) > 1

union all
select ocha_pcode, 'P-code mapped from more than one block'
from x group by ocha_pcode having count(*) > 1

union all
select x.ocha_pcode, 'not a current province of the spine'
from x left join spine s on s.source_pcode = x.ocha_pcode
where s.source_pcode is null and x.ocha_pcode <> 'NP'

union all
select 'total', 'expected 8 rows, found ' || count(*)
from x having count(*) <> 8
