# ADR-0017: An estimate's uncertainty is a side table, and a figure that has one never appears without it

**Status:** Accepted · 2026-12-23 · Extends [ADR-0003](0003-canonical-observation-model.md)

## Context

NSO's small-area poverty estimates are the first figures here that arrive with
their own margin of error, and the margin is large. In 232 of the 753 local
governments the standard error is more than 30% of the rate. A map or ranking of
those rates that leaves the margin out shows differences that are not there.

The farm estimates already in staging come with standard errors and limits, and
most survey data we may add later does too. The observation model had nowhere to
put them.

## Decision

**1. Uncertainty lives in `observation_intervals`,** one row per observation that
has any: standard error, lower and upper 95% limits, and `interval_basis`. It
joins on `observation_id`, as `observation_dimensions` does.

**2. `interval_basis` says who computed the interval.** `published` limits are
the source's. Where a source gives only a standard error or a mean squared
error, the limits are the estimate plus or minus 1.96 standard errors, held
within the possible range, and marked `normal_approximation`.

**3. A page that shows a figure with an interval shows the interval too.** Such
figures are not ranked as if the order were certain.

## Consequences

**Good.** The fact table, its keys and its revision history are untouched, and
the next survey needs no schema change. An observation without a row is one
whose source reports no uncertainty, not one that is exact.

**Costs.** A reader of `observations` alone can miss the margin. The indicator's
caveats point to it. A change to an interval while the estimate holds still
makes no revision row, because the history follows values.

## Alternatives rejected

**Columns on `observations`:** empty for all but about 1,700 of 400,000 rows,
and a change to the shape every consumer and the history depend on.

**The margin as an indicator of its own:** it would appear in the catalogue as
something to browse, separated from the figure it qualifies.

**A dimension with members `lower` and `upper`:** a limit is not a part of the
population, and code that sums or lists members would treat it as one.
