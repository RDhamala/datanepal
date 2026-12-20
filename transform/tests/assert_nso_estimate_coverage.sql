-- Exactly one record per in-scope code in each independent table.
with actual as (
    select 'poverty' as measure, place_id, ocha_pcode
    from {{ ref('int_nso_estimates__poverty_2023') }}
    union all
    select 'local farms', place_id, ocha_pcode
    from {{ ref('int_nso_estimates__agriculture_local_2021_22') }}
    union all
    select 'holdings', place_id, ocha_pcode
    from {{ ref('int_nso_estimates__agriculture_2021_22') }}
),
expected as (
    select 'poverty' as measure, place_id, ocha_pcode from {{ ref('places') }}
    where is_current and admin_level in (2, 3)
    union all
    select 'local farms', place_id, ocha_pcode from {{ ref('places') }}
    where is_current and admin_level = 3
    union all
    select 'holdings', place_id, ocha_pcode from {{ ref('places') }}
    where is_current and admin_level in (0, 1, 2)
),
tally as (
    select *, 1 as delta from actual
    union all
    select *, -1 as delta from expected
)
select measure, place_id, ocha_pcode
from tally
group by measure, place_id, ocha_pcode
having sum(delta) <> 0 or place_id is null
