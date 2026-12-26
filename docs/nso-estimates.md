# Poverty and agricultural estimates

These National Statistics Office (NSO) tables contain aggregate estimates only.
The loader reads pinned extracts and makes no network requests. The poverty
rates and numbers of people are published (`int_poverty_estimates`); the
poverty gap and severity are staged for review only. Both agricultural tables
publish as `nso-nsca-2021-22`: holdings, land and parcels for Nepal, provinces
and districts, and land with NSO's 95% limits for local governments. Farm
population stays in staging. Collected on 20 December 2026; the survey table on
23 December 2026. The NSO published all three reports. The extracts are
structured transcriptions of the indexed official tables, with the OCHA
P-code appended during review. They are not copies of the portal spreadsheets.

| Extract in ingestion/snapshots/nso | Official source | Coverage |
| --- | --- | --- |
| poverty_2023.csv | [Small Area Estimation of Poverty 2023](https://giwmscdnone.gov.np/media/pdf_upload/Small%20Area%20Estimation%20of%20Poverty%2C%202023_a64dhsj.pdf), annexes C1 and C2 | 753 local governments and 77 districts |
| poverty_survey_2022_23.csv | The same report, table 1. Both indexed copies agree on every figure | Survey rates and 95% intervals, Nepal and seven provinces |
| agriculture_local_2021_22.csv | [Agricultural census 2021/22, technical report](https://www.agricensusnepal.gov.np/upload_file/files/post/1731651411_125728346_Agriculture%20Census%202021_Technical%20Report%20on%20Reliability%20of%20Data.pdf), M1 and M2 | Farm population and holding area in hectares, 753 local governments |
| agriculture_2021_22.csv | [Agricultural census 2021/22, national report](https://agricensusnepal.gov.np/download/709), table 1 | Holdings, area and parcels for Nepal, seven provinces and 77 districts |

## Reproduce the staging checks

Run `python -m ingestion.run --source nso_estimates` in the project environment.
Run `python -m unittest discover -s tests -p test_nso_estimates.py` for the
snapshot controls. With the geographic spine built, run
`dbt build --profiles-dir . --select "stg_nso_estimates__*+"` from transform.
The three intermediate relations join the published geography on the exact
current OCHA code. The coverage test checks every expected place exactly once.

The agricultural tables are not trusted to their reviewed codes alone.
`int_nsca_places` resolves every row again from NSO's printed names, as the
population census is matched: district, base name and the unit type from the
name's suffix, which must agree with the spine. 724 of 753 local names match
the spine or the 2021 census spelling directly; 29 are paired by hand in
`nsca_name_fixes` (15 by elimination, 14 in pairs) and 9 district spellings in
`nsca_district_names`. `assert_nsca_places_agree_with_pcodes` fails the build
unless all 838 rows resolve and reach the same place as their code.

The serials in C1 and M1/M2 agree after district and local name review. They
identify rows within these editions only. The CSVs retain the printed labels
beside the reviewed code. Never join another edition on row order or spelling.
Recheck district, type, and name within district when replacing a snapshot.
For example, C1 serial 749 is Mahakali in Kanchanpur, named Dodhara Chandani
in the agricultural report and the spine. C1 serial 298 is Shuva Kalika in
Rasuwa. The 2021 census household count of residents corroborated the code
for each of the seven C1 names that required an alias. Where spellings agree,
the matching keys were district, place type and name. The statistical
reference populations are retained even where they differ from the census.

## Interpretation and release checks

- The poverty headcount, gap and severity are model estimates in percent.
  The mean squared errors use the report's original scale. A printed zero
  may be rounded. Keep the reported estimated poor and reference population.
  The local and district domains were estimated separately. Their sums differ.
  Do not derive a national survey estimate by summing districts or averaging rates.
- Compared with the [other indexed copy](https://giwmscdnone.gov.np/media/pdf_upload/Small%20Area%20Estimation%20of%20Poverty%2C%202023_unyvzg4.pdf),
  the primary extract resolves two headcount inconsistencies. Hetauda is
  7.70% and Madhuwan is 35.48%. Both agree with the reported poor counts
  within rounding. Five further differences in gap or MSE fields at C1 serials
  46, 456, 463, 502 and 581 need workbook confirmation. Retain the primary
  edition consistently. The rates agree, so they are published and the gap and
  severity are not. Check [resource e3ad1f30](https://data.nsonepal.gov.np/dataset/nlss-2022_23-section-06education-xlsx/resource/e3ad1f30-6a2e-4f04-ac3a-4b1eb0acdee3)
  before publishing the gap or severity.
- Farm population counts people. Agricultural holdings are operating units.
  M1/M2 include standard errors, lower and upper 95% limits and relative
  standard errors as ratios. The 753 estimates of area sum to 2,218,416
  hectares. Table 1 gives 2,218,409.9 hectares nationally at higher precision.
  Each district reconciles within the rounding of its local estimates.
  Use the national report for national figures. Municipal holding counts,
  tenure, parcels and livestock still require the
  [local CSVs](https://data.nsonepal.gov.np/dataset/local-level).
- The pages of the poverty report we could read state no reuse terms. It is
  catalogued as `gov-open`, like other government publications without a stated
  licence, and NSO is still to be asked for terms. The agricultural census
  states none either and is catalogued `gov-open` the same way; the 2021
  population census's `nso-official-statistics` rests on that census portal's
  own terms page, which does not cover it. Preserve the published totals even when
  the components round differently.
