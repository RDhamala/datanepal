{{ config(materialized = 'view') }}

/*
  ECN House of Representatives results by FPTP constituency, 2082 BS (2026).
  Already reduced to party totals in the connector -- the only personal field
  that exists anywhere in this pipeline is member_name_ne, on the elected row,
  per docs/adr/0010. Staging types and trims; it joins nothing.
*/

select
    cast(ecn_district_id as integer)   as ecn_district_id,
    cast(constituency_no as integer)   as constituency_no,
    trim(party_id)                     as party_id,
    trim(party_name_ne)                as party_name_ne,
    cast(votes as double)              as votes,
    cast(elected as boolean)           as elected,
    nullif(trim(member_name_ne), '')   as member_name_ne
from {{ source('raw_ecn_hor', 'hor_2026_constituencies') }}
