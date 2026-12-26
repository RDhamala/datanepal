select
    pcode as ocha_pcode,
    area,
    headcount_pct,
    low_95,
    high_95,
    sample_households
from {{ source('raw_nso_estimates', 'poverty_survey_2022_23') }}
