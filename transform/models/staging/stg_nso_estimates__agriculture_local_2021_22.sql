select
    pcode as ocha_pcode,
    serial as source_serial,
    district,
    area,
    farm_population,
    people_se,
    people_low,
    people_high,
    people_rse,
    area_ha,
    area_se,
    area_low,
    area_high,
    area_rse
from {{ source('raw_nso_estimates', 'agriculture_local_2021_22') }}
