-- Keep unmatched rows visible to the coverage test.
select p.place_id, p.admin_level, s.*
from {{ ref('stg_nso_estimates__poverty_2023') }} s
left join {{ ref('places') }} p
  on s.ocha_pcode = p.ocha_pcode and p.is_current
