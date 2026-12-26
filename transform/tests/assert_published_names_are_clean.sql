{{ config(severity = 'error', error_if = '>0') }}

/*
  Every published name is clean: NFC, no zero-width characters, no leading,
  trailing or doubled spaces. None of these show on screen, and each one
  breaks an exact lookup -- जगन्‍नाथ with a zero-width joiner and जगन्नाथ
  without one are different strings to every join, search box and
  spreadsheet downstream. The cleaning lives in macros/names.sql and is
  applied where each mart takes its names; this is what notices a new mart
  or a new name column that skipped it.
*/

{% set checks = [
    ('places', 'name_en'), ('places', 'name_ne'), ('places', 'parent_name_en'),
    ('place_names', 'name'),
    ('dimension_members', 'name_en'), ('dimension_members', 'name_ne'),
    ('geography', 'palika_name_ne'), ('geography', 'palika_name_en'),
    ('geography', 'province_name_ne'),
    ('place_boundaries', 'name_ne'), ('place_boundaries', 'name_en'),
    ('indicators', 'name_en'), ('indicators', 'name_ne'),
] %}

{% for table, col in checks %}
select '{{ table }}.{{ col }}' as field, {{ col }} as value
from {{ ref(table) }}
where {{ col }} is not null
  and (
      {{ col }} <> nfc_normalize({{ col }})
      or regexp_matches({{ col }}, '[\x{200B}-\x{200D}\x{2060}\x{FEFF}]')
      or {{ col }} <> trim({{ col }})
      or regexp_matches({{ col }}, '\s\s')
  )
{% if not loop.last %}union all{% endif %}
{% endfor %}
