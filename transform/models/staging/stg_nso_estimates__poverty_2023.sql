select
    pcode as ocha_pcode,
    serial as source_serial,
    level as source_level,
    province,
    district,
    area,
    headcount_pct,
    gap_pct,
    severity_pct,
    estimated_poor,
    headcount_mse,
    gap_mse,
    severity_mse,
    reference_population
from {{ source('raw_nso_estimates', 'poverty_2023') }}
