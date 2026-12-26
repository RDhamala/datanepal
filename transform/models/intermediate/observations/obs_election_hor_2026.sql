/* -------------------------------------------------------------- elections */

/*
  House of Representatives results, 2082 BS (2026).

  National only, dimensioned by party -- no constituency-level place, no
  crosswalk, the same shape as the economy series above except that every
  observation carries a dimension where economy's carry none.

  Three indicators, not one, because FPTP seats and PR votes answer different
  questions and are not interchangeable: fptp_seats_won is a seat count from
  a completed count (validated at ingestion to sum to 165); pr_votes_received
  and pr_vote_share_pct describe the proportional ballot, which is a vote
  count, not the seat allocation Nepal's PR formula would produce from it --
  see ingestion/sources/ecn_hor.py for why that formula is not reimplemented
  here.
*/

with election_hor_2026 as (
    select
        'ecn-hor-2026'                              as dataset_id,
        case s.result_type
            when 'fptp_seats'       then 'hor_fptp_seats_won'
            when 'pr_votes'         then 'hor_pr_votes_received'
            when 'pr_vote_share_pct' then 'hor_pr_vote_share_pct'
        end                                          as indicator_id,
        c.place_id,
        date '2026-03-05'                           as period_start,
        date '2026-03-05'                           as period_end,
        'instant'                                   as period_type,
        s.value                                     as value_numeric,
        cast(null as varchar)                       as value_text,
        case s.result_type
            when 'fptp_seats' then 'count'
            when 'pr_votes'   then 'count'
            else 'percent'
        end                                          as unit_id,
        'actual'                                    as status,
        [struct_pack(dimension_id := 'party', member_id := s.party_id)] as dimensions
    from {{ ref('stg_ecn__hor_2026') }} s
    cross join (
        select place_id from {{ ref('int_places') }} where place_type = 'country'
    ) c
),

/*
  Constituency results. Two indicators, both keyed to the seat's place and the
  party dimension:

  - votes per party. Independents are one member, summed in the connector --
    several can stand in one seat, and their individual totals would identify
    them.
  - the elected member, as value_text: the name ECN publishes, in Devanagari,
    never romanised. Only the winner has a row; ADR-0010 is why a name is here
    at all and why no other candidate's is.
*/
election_hor_2026_constituencies as (
    select
        'ecn-hor-2026'                              as dataset_id,
        k.indicator_id,
        p.place_id,
        date '2026-03-05'                           as period_start,
        date '2026-03-05'                           as period_end,
        'instant'                                   as period_type,
        case k.indicator_id when 'hor_fptp_votes_received' then s.votes end
                                                     as value_numeric,
        case k.indicator_id when 'hor_fptp_elected_member' then s.member_name_ne end
                                                     as value_text,
        case k.indicator_id when 'hor_fptp_votes_received' then 'count' else 'name' end
                                                     as unit_id,
        'actual'                                    as status,
        [struct_pack(dimension_id := 'party', member_id := s.party_id)] as dimensions
    from {{ ref('stg_ecn__hor_2026_constituencies') }} s
    inner join {{ ref('ecn_district_crosswalk') }} x using (ecn_district_id)
    inner join {{ ref('int_places') }} p
        on p.place_id = {{ derive_place_id("'electoral_constituency'", "x.ocha_pcode || ':hor-fptp:' || s.constituency_no") }}
    cross join (
        values ('hor_fptp_votes_received'), ('hor_fptp_elected_member')
    ) k(indicator_id)
    where k.indicator_id = 'hor_fptp_votes_received' or s.elected
)

select * from election_hor_2026
union all by name
select * from election_hor_2026_constituencies
