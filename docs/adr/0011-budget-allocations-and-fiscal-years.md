# ADR-0011: A budget allocation is a status, and a fiscal year is cited data

**Status:** Accepted · 2026-12-16 · Extends [ADR-0003](0003-canonical-observation-model.md)

## Context

The platform is about to publish its first public-finance figures: the
Ministry of Finance's intergovernmental fiscal transfer book, which allocates
federal grants to each of the 753 local governments. The code crosswalk is
already merged (`mof_budget_code_crosswalk`). The amounts are not, because
two things about them have nowhere honest to go in the observation model.

**They are allocations, not spending.** An allocation is what a government
decides to give a body for a year. What actually moves is reported later by
the Financial Comptroller General Office, and it differs by design, not by
error. Capital spending is the chronic case: reporting on FY 2081/82 put it at
63.2% of its allocation as the year closed. ADR-0003's `status` has seven
values, `actual · provisional · estimate · projection · forecast · suppressed ·
not_collected`, and none of them says this. The nearest are wrong in ways that
matter:

- `actual` describes the decision correctly, but the indicator will name a
  flow, a transfer to a local government. When FCGO's figures for the same
  flow arrive, they will also be `actual`, and the two will be
  indistinguishable on a page.
- `estimate` already means a modelled statistical value. Since PR 27 it marks
  the World Bank series the WDI itself calls modelled. MoF's own vocabulary
  calls a budget a बजेट अनुमान, a "budget estimate", so the English word would
  collide with the meaning this project gave it.
- `forecast` is a prediction of an outcome. An allocation is a legal
  appropriation: it is not wrong when spending falls short of it.

**They cover Nepal's fiscal year, not a calendar year.** The year runs from
Shrawan 1 to the last day of Ashadh: mid-July to mid-July, spanning two
Gregorian years. `fiscal_year` has sat in the accepted `period_type` values
since ADR-0003, and nothing has used it. Three things go wrong if it is used
naively, in increasing order of seriousness:

- **The boundary is not a fixed Gregorian date.** Shrawan 1 falls on 16 or 17
  July depending on the year. For 2082 itself, secondary sources disagree:
  most give 17 July 2025, at least one 16 July. A rule like "starts 16 July"
  would be wrong in some years, silently.
- **The site would label it with the wrong year.** `web/lib/data.ts` derives
  a figure's period from the first four characters of `period_start`, in 14
  places. FY 2082/83 starts in July 2025, so it would be captioned "2025". A
  reader would take that for calendar 2025, or worse, for the year the money
  was spent.
- **It would share an axis with calendar years.** A trend chart keyed on that
  same four-character year would place FY 2082/83 beside World Bank calendar
  2025, half a year out of register, with nothing on the chart to say so.

The failure to fear is the one this project already names in `CLAUDE.md` for
projections: a figure that is individually correct, presented as something
it is not.

## Decision

1. **`allocation` joins `status`.** It means an amount a government has
   appropriated or assigned for a period, as opposed to an amount spent,
   released or received. The indicator names the flow, and the status says
   which value of it this is. So the MoF transfer to a local unit is
   `status = 'allocation'`, and an FCGO figure for the same transfer, when one
   is ingested, is `status = 'actual'` in its own dataset. This is the same
   shape population already has, where census counts and projections are one
   indicator told apart by status. It inherits the guards that shape built:
   the headline and comparison code in `web/lib/data.ts` already refuses to
   compare across statuses, and `statusLabel` puts a label on everything that
   is not `actual`. An allocation will read "allocation" wherever it appears,
   without any page having to remember to say so.

2. **A fiscal year's dates come from a cited seed, never a rule.**
   `period_type = 'fiscal_year'` observations carry `period_start` = Shrawan 1
   and `period_end` = the last day of Ashadh, as Gregorian dates, inclusive at
   both ends like every other period here. The dates come from
   `np_fiscal_years`: one row per fiscal year, giving the label as government
   writes it (`2082/83`), the two dates, and the government notice or calendar
   the dates were read from. A test fails the build if any `fiscal_year`
   observation's dates do not match a seed row exactly, or if consecutive seed
   rows are not contiguous. A fiscal year with no cited row cannot be
   published. That is deliberate: a missing year is visible, a guessed
   boundary is not.

3. **A fiscal year is shown by its own name.** Every period the site displays
   goes through one formatter. It writes a `fiscal_year` as `FY 2082/83`, and
   in Nepali mode as `आ.व. २०८२/८३`; calendar periods keep their current form.
   The label is derived from `period_start`: Shrawan 1 always falls in July, so
   the fiscal year starting in July of AD year Y is BS Y+57/Y+58. The seed
   test asserts that rule against every seed row, so the derivation and the
   cited label cannot drift apart. A trend chart never puts fiscal years and
   calendar years on one axis.

4. **Amounts are stored in rupees.** MoF's book prints Rs lakh. The connector
   converts at ingestion (× 100,000) to `npr_current`. The conversion is
   tested by summing the converted values against the total the budget speech
   states, which is an external expectation rather than the book agreeing
   with itself.

What this refuses to do: convert a fiscal year to the calendar year it starts
or ends in; record an allocation as `actual` because the decision happened;
and approximate a boundary because the exact date is tedious to find.

## Alternatives considered

**Separate indicators for allocated and spent, all `actual`.** Clean in the
data, and it needs no new vocabulary. Rejected because the label would then
depend on every page reading the indicator's name carefully.
`statusLabel('actual')` returns nothing, so an allocation would render bare,
exactly like a census count. The status already exists to carry "this is not
a plain measured value", and every guard is built on it.

**A `budget_stage` dimension** (allocated, revised, released, spent) on one
indicator. This is more expressive, and it will be the right answer if a
single source ever carries several stages at once. Rejected for now because
dimensions are filtered, not labelled. A page that forgot to filter would sum
allocated and spent into one meaningless figure. ADR-0003 already accepts that
risk for totals coexisting with components, and extending it to money is the
wrong direction.

**Reusing `estimate` or `forecast`.** Rejected above: each already means
something else, and the meaning of `estimate` was settled in this repo this
week.

**Storing the fiscal year as the calendar year it ends in**, the World Bank
convention for some countries. Rejected because it publishes a period that
Nepal's own government does not use, and that no reader can match back to the
budget speech.

**A `period_label` column on observations.** That would mean a schema change
touching every row and every reader, for a label that can be derived
deterministically and tested against a cited seed.

## Consequences

**Good.** The first budget dataset needs no change to the shape of the
observation model: one status value, one seed and one formatter. An
allocation cannot reach a page unlabelled, and a fiscal year cannot be
captioned as a calendar year once the formatter is in place. When FCGO actuals
arrive, allocation and spending for the same flow sit side by side, already
distinguishable. The existing mixed-reference-period warning covers the new
risk too. Transfers per person for FY 2082/83 divided by 2021 census
population mixes periods, and the place profile already says so when a section
does that.

**Costs.** The 14 call sites in `web/lib/data.ts` that slice a year out of
`period_start` must go through the period formatter before any fiscal-year
indicator renders. Until they do, an unconverted call site is the new failure
mode: it would caption FY 2082/83 as "2025". The connector PR carries that
work, with a test that renders every `fiscal_year` observation's label and
asserts the `FY yyyy/yy` form. Each new fiscal year also needs a cited seed
row before its data can publish: a small manual step every July, on purpose.

**Not verified.** Shrawan 1, 2082 is reported as 17 July 2025 by several
sources and as 16 July by at least one. The seed must cite a government
notice, not a news report, and that notice has not been located yet. Neither
has one for 2081/82. Whether MoF's 2083/84 book keeps the same codes is also
unknown, since its PDF cannot be read as text.

**Reversal cost.** Low today, because no observation uses either `allocation`
or `fiscal_year`. It grows with every budget dataset. Removing the status
later means relabelling every allocation, and moving fiscal years to another
convention means re-dating them and every chart that reads them.

## Triggers for revisiting

- **A source with more than one budget stage in one dataset.** For example,
  original and revised estimates in one book. The uniqueness key (dataset,
  indicator, place, period, dimension_key) has no room for both. That is when
  the `budget_stage` dimension becomes necessary, or a `revised_allocation`
  status if the stages never mix on a page.
- **Sub-annual fiscal periods.** FCGO reports by Nepali month. A BS month does
  not map to a Gregorian one any more than a fiscal year does, and it would
  need the same treatment: cited dates and its own label.
