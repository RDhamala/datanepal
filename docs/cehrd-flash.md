# Flash I school census

CEHRD publishes the Flash I report each year from IEMIS, the school census
every school enters at the start of the academic year. Only two editions have
spreadsheet annexes: 2081 (2024/25,
[annex page](https://cehrd.gov.np/content/14541/annex-file/)) and 2082
(2025/26, [report page](https://cehrd.gov.np/content/15831/flash-i-report-2082/)).
The pages for 2074 to 2080 hold a PDF report or nothing, so those years are
not read. The annexes are aggregates: one row per local government, district,
province and Nepal, and no school, pupil or teacher is named.

`ingestion/sources/cehrd_flash.py` reads annexes 2 (schools), 4 (students) and
11 (teachers). It refuses an edition unless each table has 753 local
governments, 77 districts and 7 provinces in the same rows, every subtotal
adds up, girls plus boys and community plus private equal each total, and
Nepal's totals equal the ones the report prints. The held teacher figures
below are named in `held()` and are not held to the last two identities.

## Published

| Indicator | Editions | Breakdown |
| --- | --- | --- |
| `schools` | 2081, 2082 | community, institutional |
| `school_students` | 2081, 2082 | grade band, sex, community, institutional |
| `community_school_teachers` | 2082 | grade band, sex |
| `community_school_students_per_teacher` | 2082 | grade band |

Students per teacher is computed here: community students in a grade band
divided by community teachers in that band. It is left out where a place has
no community teachers in a band. Nepal's figures round to the report's own:
19, 33, 19 and 50 for grades 1-5, 6-8, 9-10 and 11-12.

In 2081 the report counts religious schools (gumba, madrasa, gurukul) apart
from community schools. The annexes count them as community schools, like
everything in 2082. So the connector checks 2081's community students against
the report's community and religious columns added together.

## Matching places

The annexes carry CEHRD's English names and no codes. Places are matched in
`int_cehrd_flash_places` on (district, unit type, name), like the census. The
unit type comes from the name's suffix and must agree with the spine. A name
matches if it is the spine's name, or the BIPAD portal's name for the same
code, after `nso_norm`. That reaches 733 of the 789 spellings across both
editions. The other 56 are in `transform/seeds/cehrd_flash_name_fixes.csv`,
each with its method:

- `elimination` (47): once every other unit of that type in the district has
  matched, one is left on each side.
- `pair` (9): two units of the same type remain in a district, and the names
  pair off plainly (Phalelung and Falelung).

Provinces and districts spelled differently are in
`cehrd_flash_area_names.csv`. There is no edit distance or phonetic matching.
`assert_cehrd_flash_places_are_total` fails the build unless every table of
every edition reaches all 753 local governments, and
`assert_cehrd_flash_rows_agree` checks that a row resolves to the same place
in every table.

## Read but not published

**Enrolment rates (Annex 7).** In 2082 the gross enrolment rate for grades
1-5 is over 100% in almost every local government and reaches 1,384% in one.
The net rate is exactly 100 in 262 local governments for grades 1-5 and 286
for grades 6-8, so it has been capped. Nepal's grade 6-8 rates in the annex
(117.6 gross, 100 net) disagree with the report's table 4.7 (108.9 and 96.3),
and the boys' grade 1-8 gross rate, 147.3, is above both of the bands it
combines. A rate over 100% can be honest; these cannot all be. Student counts
are published instead.

**Students per teacher (Annex 12).** In some districts the place names are
out of step with the figures: Sangurigadhi carries Sahidbhumi's ratio, and
Parsa's rows are rotated. The ratio is computed from annexes 4 and 11
instead.

**Teachers in institutional schools.** In 2082 they equal 2081's in about 98%
of local governments, and grades 11-12 read 0 everywhere.

**Teachers in 2081.** Annex 11, Annex 12 and the report disagree with each
other, and female plus male differs from the total in 1,558 rows of table
11.1.

## Refreshing

The connector waits 10 seconds between pages, as `robots.txt` asks. A new
edition needs its page in `EDITIONS`, its year in `ACADEMIC_YEAR`, and the
report's totals in `REPORTED`. Then
`python -m ingestion.run --source cehrd_flash --write-snapshots` and
`make data`. New spellings that do not resolve fail
`assert_cehrd_flash_places_are_total`; add them to the fixes seed with a
reason, never a guess.
