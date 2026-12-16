{{ config(severity = 'error', error_if = '>0') }}

/*
  Seats per province, against the 2017 delimitation rather than against
  themselves. assert_current_place_counts holds the national total at 165;
  this holds its distribution, which is what a crosswalk row pointing a
  district into the wrong province would disturb while leaving the total
  intact.
*/

with expected(province_pcode, seats) as (
    values ('NP01', 28), ('NP02', 32), ('NP03', 33), ('NP04', 18),
           ('NP05', 26), ('NP06', 12), ('NP07', 16)
),

actual as (
    select pr.ocha_pcode as province_pcode, count(*) as seats
    from {{ ref('places') }} c
    inner join {{ ref('places') }} d on d.place_id = c.parent_place_id
    inner join {{ ref('places') }} pr on pr.place_id = d.parent_place_id
    where c.place_type = 'electoral_constituency' and c.is_current
    group by 1
)

select e.province_pcode, e.seats as expected, coalesce(a.seats, 0) as actual
from expected e
left join actual a using (province_pcode)
where coalesce(a.seats, 0) <> e.seats
