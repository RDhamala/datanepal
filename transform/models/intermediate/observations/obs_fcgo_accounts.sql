/*
  FCGO: the same flow as mof_transfers, as it actually happened. The federal
  ledger's release (निकासा) to each local government is status 'actual' in
  its own dataset (ADR-0011), so allocation and release sit side by side and
  are told apart by status, never summed. The ledger carries one amount per
  local government with no grant-type split, so it is published only at
  grant_type = all, expenditure_class = all: the member the allocation's own
  total uses, which is what lets the two be set against each other.
*/

with fcgo_local as (
    select x.ocha_pcode, fy.period_start, fy.period_end, s.released as amount
    from {{ ref('stg_fcgo__local_releases') }} s
    inner join {{ ref('mof_budget_code_crosswalk') }} x using (budget_code)
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
),

fcgo_rolled as (
    select ocha_pcode as pcode, period_start, period_end, amount from fcgo_local
    union all
    select left(ocha_pcode, 6), period_start, period_end, amount from fcgo_local
    union all
    select left(ocha_pcode, 4), period_start, period_end, amount from fcgo_local
    union all
    select 'NP', period_start, period_end, amount from fcgo_local
),

fcgo_releases as (
    select
        'fcgo-consolidated-financial-statements'   as dataset_id,
        'federal_transfers_to_local_governments'   as indicator_id,
        pi.place_id,
        r.period_start,
        r.period_end,
        'fiscal_year'                              as period_type,
        cast(sum(r.amount) as double)              as value_numeric,
        cast(null as varchar)                      as value_text,
        'npr_current'                              as unit_id,
        'actual'                                   as status,
        [
            struct_pack(dimension_id := 'expenditure_class', member_id := 'all'),
            struct_pack(dimension_id := 'grant_type',        member_id := 'all')
        ]                                          as dimensions
    from fcgo_rolled r
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
    group by pi.place_id, r.period_start, r.period_end
),

/*
  What local governments themselves spent: total expenditure from their own
  consolidated-fund accounts (FCGO schedule 4.1), which draws on own revenue,
  revenue sharing, and federal and province grants together. Status 'actual'.

  Rows carry a serial, not a code, so they reach the spine through
  fcgo_local_account_crosswalk (serial -> MoF code) and then the same MoF
  crosswalk as releases. Both joins are inner; assert_fcgo_local_accounts_
  reconcile counts schedule rows against observations so a row that fails
  either join fails the build rather than vanishing.

  Rolled up like releases: district, province and national figures are sums
  of their local governments and include no province or federal spending.
  No dimensions -- the schedule has one expenditure figure per unit, with no
  split by current and capital.
*/
fcgo_accounts_local as (
    select m.ocha_pcode, fy.period_start, fy.period_end, s.total_expenditure as amount
    from {{ ref('stg_fcgo__local_accounts') }} s
    inner join {{ ref('fcgo_local_account_crosswalk') }} x
        on x.fiscal_year = s.fiscal_year and x.serial = s.serial
    inner join {{ ref('mof_budget_code_crosswalk') }} m on m.budget_code = x.budget_code
    inner join {{ ref('np_fiscal_years') }} fy on fy.fiscal_year = s.fiscal_year
),

fcgo_accounts_rolled as (
    select ocha_pcode as pcode, period_start, period_end, amount from fcgo_accounts_local
    union all
    select left(ocha_pcode, 6), period_start, period_end, amount from fcgo_accounts_local
    union all
    select left(ocha_pcode, 4), period_start, period_end, amount from fcgo_accounts_local
    union all
    select 'NP', period_start, period_end, amount from fcgo_accounts_local
),

fcgo_local_expenditure as (
    select
        'fcgo-consolidated-financial-statements'   as dataset_id,
        'local_government_expenditure'             as indicator_id,
        pi.place_id,
        r.period_start,
        r.period_end,
        'fiscal_year'                              as period_type,
        -- The schedule reports rupees and paisa. Summing binary doubles in
        -- parallel generated spurious revisions of less than one paisa.
        cast(sum(cast(r.amount as decimal(20, 2))) as double) as value_numeric,
        cast(null as varchar)                      as value_text,
        'npr_current'                              as unit_id,
        'actual'                                   as status,
        cast([] as struct(dimension_id varchar, member_id varchar)[]) as dimensions
    from fcgo_accounts_rolled r
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
    group by pi.place_id, r.period_start, r.period_end
)

select * from fcgo_releases
union all by name
select * from fcgo_local_expenditure
