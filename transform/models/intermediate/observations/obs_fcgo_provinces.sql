/*
  FCGO annex 2.7: what each province government spent, by function of
  government (COFOG division), status 'actual'. The groups within each
  division are not published; they were used at ingestion to check that
  every division is whole.

  Columns reach provinces through fcgo_province_crosswalk and years through
  np_fiscal_years, both inner joins. assert_fcgo_province_functions_
  reconcile counts staged rows against published ones, so a row that fails
  either join fails the build rather than vanishing.

  Nepal is the sum of the seven provinces: province governments together,
  without federal or local spending. A division the table does not print
  (defence in 2079/80) is absent, not zero.
*/

with members as (
    select * from (values
        ('01', 'general_public_services'),
        ('02', 'defence'),
        ('03', 'public_order_safety'),
        ('04', 'economic_affairs'),
        ('05', 'environmental_protection'),
        ('06', 'housing_community_amenities'),
        ('07', 'health'),
        ('08', 'recreation_culture_religion'),
        ('09', 'education'),
        ('10', 'social_protection'),
        ('total', 'all')
    ) as t(cofog_code, member_id)
),

province as (
    select x.ocha_pcode, fy.period_start, fy.period_end, m.member_id, s.amount
    from {{ ref('stg_fcgo__province_functions') }} s
    inner join members m using (cofog_code)
    inner join {{ ref('fcgo_province_crosswalk') }} x using (province_column)
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    where s.cofog_level in ('division', 'total')
),

rolled as (
    select ocha_pcode as pcode, period_start, period_end, member_id, amount from province
    union all
    select 'NP', period_start, period_end, member_id, amount from province
)

select
    'fcgo-province-expenditure'                 as dataset_id,
    'province_government_expenditure'           as indicator_id,
    pi.place_id,
    r.period_start,
    r.period_end,
    'fiscal_year'                               as period_type,
    cast(sum(r.amount) as double)               as value_numeric,
    cast(null as varchar)                       as value_text,
    'npr_current'                               as unit_id,
    'actual'                                    as status,
    [struct_pack(dimension_id := 'cofog', member_id := r.member_id)] as dimensions
from rolled r
inner join {{ ref('int_place_identifiers') }} pi
    on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
group by pi.place_id, r.period_start, r.period_end, r.member_id
