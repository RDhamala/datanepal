/*
  Schools, students and teachers from CEHRD's Flash I annexes, for every local
  government, district, province and Nepal, as the annexes give each level.
  The connector has already checked that each level adds up to the one above
  and that Nepal's figures are the report's.

  What is not published, and why (docs/cehrd-flash.md):
  - Teachers in institutional schools, and so in all schools: the 2082
    figures repeat 2081's in about 98% of local governments, with the same
    national totals, and grades 11-12 read zero.
  - Teachers in 2081: the annex, its own students-per-teacher table and the
    report give three different counts, and female plus male is not the
    total in 1,558 rows.
  - The ratio of students to teachers is therefore 2082 only, community
    schools only, worked out here from the two counts it is made of, as
    CEHRD's report does (19 students per teacher in grades 1-5 nationally).
*/

with figures as (
    select f.*, p.place_id
    from {{ ref('stg_cehrd__flash_figures') }} f
    inner join {{ ref('int_cehrd_flash_places') }} p
        on p.row_level = f.row_level
       and p.province_name = f.province_name
       and coalesce(p.district_name, '~') = coalesce(f.district_name, '~')
       and coalesce(p.base_name, '~') = coalesce(f.base_name, '~')
       and coalesce(p.unit_type, '~') = coalesce(f.unit_type, '~')
),

schools as (
    select
        'schools' as indicator_id, place_id, period_start, period_end, value, 'count' as unit_id,
        [struct_pack(dimension_id := 'school_management', member_id := management)] as dimensions
    from figures
    where indicator = 'schools'
),

-- Grades 1 to 12 together, beside the four bands they add up from.
students as (
    select place_id, period_start, period_end, edition, school_level, management, sex, value
    from figures
    where indicator = 'students'
    union all
    select place_id, period_start, period_end, edition, 'all', management, sex, sum(value)
    from figures
    where indicator = 'students'
    group by all
),

teachers as (
    select place_id, period_start, period_end, edition, school_level, sex, value
    from figures
    where indicator = 'teachers' and management = 'community' and edition = '2082'
    union all
    select place_id, period_start, period_end, edition, 'all', sex, sum(value)
    from figures
    where indicator = 'teachers' and management = 'community' and edition = '2082'
    group by all
),

ratios as (
    select
        t.place_id, t.period_start, t.period_end, t.school_level,
        s.value / t.value as value
    from teachers t
    inner join students s
        on s.place_id = t.place_id
       and s.edition = t.edition
       and s.school_level = t.school_level
       and s.management = 'community'
       and s.sex = 'all'
    where t.sex = 'all'
      and t.school_level <> 'all'
      -- No teacher, no ratio: a place without community schools at a level.
      and t.value > 0
),

combined as (
    select * from schools

    union all

    select
        'school_students', place_id, period_start, period_end, value, 'persons',
        [
            struct_pack(dimension_id := 'school_level', member_id := school_level),
            struct_pack(dimension_id := 'school_management', member_id := management),
            struct_pack(dimension_id := 'sex', member_id := sex)
        ]
    from students

    union all

    select
        'community_school_teachers', place_id, period_start, period_end, value, 'persons',
        [
            struct_pack(dimension_id := 'school_level', member_id := school_level),
            struct_pack(dimension_id := 'sex', member_id := sex)
        ]
    from teachers

    union all

    select
        'community_school_students_per_teacher', place_id, period_start, period_end, value, 'ratio',
        [struct_pack(dimension_id := 'school_level', member_id := school_level)]
    from ratios
)

select
    'cehrd-flash'                      as dataset_id,
    indicator_id,
    place_id,
    period_start,
    period_end,
    'multi_year'                       as period_type,
    cast(value as double)              as value_numeric,
    cast(null as varchar)              as value_text,
    unit_id,
    'actual'                           as status,
    dimensions
from combined
