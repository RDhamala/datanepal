/* ---------------------------------------------------- public finance */

/*
  Federal grants allocated to local governments, from MoF's transfer books.

  status = 'allocation' and period_type = 'fiscal_year' (ADR-0011): these are
  decisions about a year that runs Shrawan 1 to the end of Ashadh, with dates
  taken from the cited np_fiscal_years seed, never computed.

  Seven figures per local government and year, on two flat dimensions:
  the total; each of the four grant types (which sum to it); and current and
  capital (which also sum to it). The equalization grant's three parts are
  nested inside it, not peers of the other grants, so they are not published
  here rather than published as a partition that double-counts.

  District, province and national figures are the sum of their local
  governments, through the P-code prefix. They are "federal grants to the local
  governments of this province", not grants to the province itself, which the
  book allocates separately and this table does not carry.
*/

with mof_local_long as (
    select
        x.ocha_pcode,
        fy.period_start,
        fy.period_end,
        k.grant_type,
        k.expenditure_class,
        case
            when k.grant_type = 'all'           and k.expenditure_class = 'all'     then s.total
            when k.grant_type = 'equalization'                                       then s.equalization_total
            when k.grant_type = 'conditional'                                        then s.conditional_total
            when k.grant_type = 'special'                                            then s.special_total
            when k.grant_type = 'complementary'                                      then s.complementary_capital
            when k.expenditure_class = 'current'                                     then s.total_current
            when k.expenditure_class = 'capital'                                     then s.total_capital
        end as amount
    from {{ ref('stg_mof__local_transfers') }} s
    inner join {{ ref('mof_budget_code_crosswalk') }} x using (budget_code)
    inner join {{ ref('np_fiscal_years') }} fy using (fiscal_year)
    cross join (
        values
            ('all', 'all'),
            ('equalization', 'all'), ('conditional', 'all'),
            ('special', 'all'), ('complementary', 'all'),
            ('all', 'current'), ('all', 'capital')
    ) k(grant_type, expenditure_class)
),

mof_rolled as (
    -- Each local unit's figure counted once at its own level and once at each
    -- ancestor: district (first 6 characters of the P-code), province (4) and
    -- country (NP).
    select l.ocha_pcode as pcode, l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
    union all
    select left(l.ocha_pcode, 6), l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
    union all
    select left(l.ocha_pcode, 4), l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
    union all
    select 'NP', l.period_start, l.period_end,
           l.grant_type, l.expenditure_class, l.amount
    from mof_local_long l
),

mof_transfers as (
    select
        'mof-intergovernmental-transfers'          as dataset_id,
        'federal_transfers_to_local_governments'   as indicator_id,
        pi.place_id,
        r.period_start,
        r.period_end,
        'fiscal_year'                              as period_type,
        cast(sum(r.amount) as double)              as value_numeric,
        cast(null as varchar)                      as value_text,
        'npr_current'                              as unit_id,
        'allocation'                               as status,
        [
            struct_pack(dimension_id := 'expenditure_class', member_id := r.expenditure_class),
            struct_pack(dimension_id := 'grant_type',        member_id := r.grant_type)
        ]                                          as dimensions
    from mof_rolled r
    inner join {{ ref('int_place_identifiers') }} pi
        on pi.id_system = 'ocha_pcode' and pi.id_value = r.pcode
    group by pi.place_id, r.period_start, r.period_end, r.grant_type, r.expenditure_class
)

select * from mof_transfers
