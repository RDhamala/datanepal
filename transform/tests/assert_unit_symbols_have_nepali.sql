/*
  Every unit with a symbol has a Nepali one, and Nepali digits inside it.

  ADR-0012: the Nepali edition never falls back to English. A unit whose
  symbol is "yr" or "/1000 live births" and has no symbol_ne would reach the
  web formatter, which throws, so the failure would surface as a broken
  `next build` far from its cause. This puts it next to the seed instead.
  Latin digits in a Nepali symbol are refused for the same reason: the page
  around them is in Devanagari digits.
*/

select unit_id, symbol, symbol_ne
from {{ ref('units') }}
where (symbol is not null and symbol_ne is null)
   or regexp_matches(coalesce(symbol_ne, ''), '[0-9]')
