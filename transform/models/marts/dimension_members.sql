{{ config(materialized = 'table') }}

-- Published reference table, passed through from the seed so consumers get it
-- alongside the facts rather than having to clone the repo.
-- Names cleaned on the way out (macros/names.sql): two party names arrive
-- from ECN with a zero-width joiner, and one with a doubled space.
select * replace (
    {{ clean_name('name_en') }} as name_en,
    {{ clean_name('name_ne') }} as name_ne
)
from {{ ref('seed_dimension_members') }}
