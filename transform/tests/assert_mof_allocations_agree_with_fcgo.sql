{{ config(severity = 'error', error_if = '>0') }}

/*
  Every MoF allocation must agree with FCGO's own original budget for the same
  local government and year, within a factor of 1.5, unless it is a known
  disagreement the site explains.

  The share released is FCGO's release over MoF's allocation. When the two
  publishers disagree about the budget itself, that share measures the
  disagreement, not the money. Phungling's FY 2081/82 allocation is 10,038 lakh
  in the MoF transfer book and 4,802.55 lakh in FCGO's ledger; divided by the
  first, its release read 41.8%, and the site headlined it as the lowest in
  Nepal (audit of 21 December 2026, F2). Against FCGO's figure it is 87.4%.

  Both are published faithfully; neither is "corrected" here. A disagreement
  listed below is shown on the page with both figures (web/lib/budget.ts
  ALLOCATION_DISAGREEMENTS, which tests/test_budget_documents.py keeps in step
  with this list) and is kept out of the national range. A new one fails the
  build, so it is looked at before it becomes a headline.

  Within 1.5x on purpose: on the build of 21 December 2026 the next widest gap
  is Sidingba at 0.85, ordinary in-year adjustment. Years compared are those
  whose FCGO ledger is read (2079/80 and 2081/82): 1,506 council-years.
*/

with compared as (
    select
        x.ocha_pcode,
        m.fiscal_year,
        m.total                     as mof_allocated,
        f.original_budget           as fcgo_original_budget,
        f.original_budget / m.total as ratio
    from {{ ref('stg_mof__local_transfers') }} m
    join {{ ref('stg_fcgo__local_releases') }} f using (fiscal_year, budget_code)
    join {{ ref('mof_budget_code_crosswalk') }} x using (budget_code)
    where m.total > 0
)

select *
from compared
where (ratio < 1 / 1.5 or ratio > 1.5)
  -- Known and explained on the page; keep in step with ALLOCATION_DISAGREEMENTS.
  and not (ocha_pcode = 'NP0101301' and fiscal_year = '2081/82')  -- Phungling, Taplejung
