# Topic page — proof cases

## Population & Demographics

The original. Headline: total population. Map: population and households.
Pyramid: yes.

## Education

The second proof case: a headline rate (`literacy_rate`) rather than a count,
with women and men set beside each other.

Deriving the national-level figures this page needed (national literacy rate,
national literacy composition) required new dbt models — see
`transform/models/intermediate/observations/`
(`census_literacy_national`, `census_literacy_composition_national`) — because
NSO's published tables start at province level with no country row. Both were
built by summing the additive components (population, literate population) at
national level and recomputing the rate, never by averaging the published
province rates, and were reconciled against NSO's own published ~76.2% national
figure before being trusted. This is the pattern to repeat for any future
national aggregate a topic page needs but the source doesn't publish directly —
see `datanepal-data-quality` for the reconciliation discipline.

## What to check before calling a topic "done"

- Does an existing key of `View` in `TopicHub.tsx` already cover it?
- Does the topic have a real national-level figure for anything it wants to lead
  with, or does one need deriving (and reconciling) first?
- Does the topic's most natural breakdown actually sum to a meaningful whole
  (a prerequisite for a stacked bar), or would a stacked bar misrepresent it?
