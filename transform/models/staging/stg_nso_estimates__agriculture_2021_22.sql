select
    pcode as ocha_pcode,
    area,
    holdings,
    wet_ha,
    dry_ha,
    area_ha,
    parcels,
    parcels_per_holding
from {{ source('raw_nso_estimates', 'agriculture_2021_22') }}
