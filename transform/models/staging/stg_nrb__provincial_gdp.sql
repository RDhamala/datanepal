{{ config(materialized = 'view') }}

/*
  NRB's provincial GDP table: GDP at producers' prices at current prices,
  one row per (fiscal year, province or national block), million rupees as
  the workbook prints them. The block label keeps NRB's own spelling
  ("Madhes", "Bagamati", "Sudur Pashchim", "Total GVA"); the crosswalk seed
  owns the mapping to the spine, not this view.

  The R (revised) and P (preliminary) markers ride the fiscal-year label in
  the file and arrive here as a separate flag column.
*/

select
    trim(block)                 as block,
    trim(fiscal_year)           as fiscal_year,
    trim(flag)                  as flag,
    cast(gdp_mn_npr as double)  as gdp_mn_npr,
    trim(table_vintage)         as table_vintage,
    source_url
from {{ source('raw_nrb_provincial_gdp', 'provincial_gdp') }}
