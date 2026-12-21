{{ config(severity = 'warn', warn_if = '>0') }}

/*
  A population projection must not imply growth over the census that the
  census itself rules out.

  UNFPA's 2023 COD-PS projection puts Nepal at 30,899,443 against the 2021
  census count of 29,164,578: +5.9% in about 1.6 years, roughly 3.7% a year,
  where the two censuses imply 0.92%. All 85 of its places sit 1.4% to 10.1%
  above their census count (audit of 21 December 2026, F1). Each figure is
  individually correct and correctly labelled, and shown beside the census it
  still read as the newer, better number.

  The projection is held from reader pages (web/lib/data.ts HELD_DATASETS)
  while this test warns. A warning rather than an error, because the rows are
  faithful to their source and stay in publish/dist with provenance; failing
  would block every other dataset's publication over one we already hold.
  When a new vintage passes, take it out of HELD_DATASETS.

  The bound: 2.5% a year over the census, compounded from the census
  reference date (its period_start, 25 November 2021) to the projection's. That is well
  above Nepal's highest intercensal rate since 1971 (2.6% between 1971 and
  1981 is the outlier; 1.35% 2001-11, 0.92% 2011-21), so it catches a
  projection from the wrong base without flagging ordinary disagreement.
  Totals only (sex = all, age_band = all). On the export of 21 December
  2026, 73 of the projection's 85 places exceed it; the median is 4.7%.
*/

with census as (
    select place_id, period_start as census_date, value_numeric as census_total
    from {{ ref('observations') }}
    where dataset_id = 'nso-nphc-2021'
      and indicator_id = 'population'
      and dimension_key = 'residence_type=all|sex=all'
),

projection as (
    select place_id, period_start, value_numeric as projected_total
    from {{ ref('observations') }}
    where status = 'projection'
      and indicator_id = 'population'
      and dimension_key = 'age_band=all|sex=all'
)

select
    p.place_id,
    p.period_start,
    c.census_total,
    p.projected_total,
    power(p.projected_total / c.census_total,
          365.25 / greatest(date_diff('day', c.census_date, p.period_start), 1)) - 1
        as implied_annual_growth
from projection p
join census c using (place_id)
where c.census_total > 0
  and power(p.projected_total / c.census_total,
            365.25 / greatest(date_diff('day', c.census_date, p.period_start), 1)) - 1
      > 0.025
