{{ config(severity = 'error', error_if = '>0') }}

/*
  The constituency results are checked against the national result ECN
  publishes separately, not just against themselves.

  - Every one of the 165 seats has exactly one elected member, with a name.
  - Seats won per party, counted from the elected members, equals
    hor_fptp_seats_won at country level for every party. That one comparison
    covers a lot: a dropped constituency file, a winner attached to the wrong
    party, and the connector's folding of independents into one member all
    show up here as a party whose count is off by one.
  - A name appears only on the elected-member indicator. The connector
    already refuses to read any other candidate's name (ADR-0010); this is
    the second lock, on what reached the warehouse.
*/

with members as (
    select o.place_id, o.value_text, d.member_id as party_id
    from {{ ref('int_observations') }} o, unnest(o.dimensions) as t(d)
    where o.indicator_id = 'hor_fptp_elected_member'
),

seats as (
    select o.value_numeric as seats, d.member_id as party_id
    from {{ ref('int_observations') }} o, unnest(o.dimensions) as t(d)
    where o.indicator_id = 'hor_fptp_seats_won'
),

per_seat as (
    select p.place_id, p.name_en, count(m.place_id) as n_members,
           count(m.value_text) as n_named
    from {{ ref('int_places') }} p
    left join members m using (place_id)
    where p.place_type = 'electoral_constituency'
    group by 1, 2
),

won as (
    select party_id, count(*) as n from members group by 1
)

select name_en as key, 'expected one named elected member, found '
       || n_members || ' members, ' || n_named || ' named' as problem
from per_seat
where n_members <> 1 or n_named <> 1

union all
select 'total', 'expected 165 constituencies, found ' || count(*)
from per_seat having count(*) <> 165

union all
select coalesce(w.party_id, s.party_id),
       'seats from constituency winners (' || coalesce(w.n, 0)
       || ') disagree with the national count (' || coalesce(s.seats, 0) || ')'
from won w
full outer join seats s using (party_id)
where coalesce(w.n, 0) <> coalesce(s.seats, 0)

union all
select observation_id, 'text value on an indicator other than the elected member'
from {{ ref('int_observations') }}
where dataset_id = 'ecn-hor-2026'
  and value_text is not null
  and indicator_id <> 'hor_fptp_elected_member'
