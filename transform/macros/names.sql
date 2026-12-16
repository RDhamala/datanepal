{#
  Two operations on names, kept apart because they promise different things.

  clean_name: encoding only. The text a reader sees keeps every letter.
    - Unicode NFC, so one spelling has one byte sequence.
    - Removes zero-width characters (ZWSP, ZWNJ, ZWJ, word joiner, BOM). In
      Devanagari a ZWJ only changes how a conjunct is drawn: NSO's
      जगन्‍नाथ carries one, which shows an explicit half-न instead of the
      usual न्न. The letters are the same and the cleaned form is the
      ordinary spelling.
    - Collapses runs of whitespace and trims.

  name_match_key: a lookup key, never displayed. It folds spellings that
  differ between sources for the same name into one string, by explicit
  rules -- no edit distance, no phonetic matching, nothing probabilistic.
  Every rule is something Nepali orthography itself treats as equivalent,
  and assert_name_keys_agree_with_ecn_crosswalk checks the rules against an
  independent, geometric mapping. A key is only ever used together with the
  place type, and within the district for local units: it identifies a name,
  not a place.
#}

{% macro clean_name(column) %}
    nullif(trim(regexp_replace(
        regexp_replace(nfc_normalize(cast({{ column }} as varchar)),
                       '[\x{200B}-\x{200D}\x{2060}\x{FEFF}]', '', 'g'),
        '\s+', ' ', 'g')), '')
{% endmacro %}


{#
  English: case, accents, punctuation and spacing fold away, and so does a
  trailing type word ("Taplejung District", "Dharmadevi Municipality"). The
  type is carried by place_type, never inferred from the word -- CLAUDE.md's
  warning about suffixes is about classifying by them, and nothing here
  classifies. Alternation is leftmost-first, so "rural municipality" is
  removed whole rather than leaving "rural".

  Romanisation variants (Chitawan / Chitwan, Tanahu / Tanahun) are not
  folded: there is no rule that relates them, only a guess, and the ten that
  matter are already an explicit seed (district_name_fixes).
#}
{% macro name_match_key_en(column) %}
    regexp_replace(
        regexp_replace(
            lower(strip_accents({{ clean_name(column) }})),
            '\s+(rural municipality|sub-?metropolitan city|metropolitan city|municipality|gaunpalika|gaupalika|nagarpalika|district|province)$',
            ''),
        '[^a-z0-9]', '', 'g')
{% endmacro %}


{#
  Nepali, in order:

  1. Clean, then drop a trailing type word -- जिल्ला, प्रदेश, and the
     local-unit words. Leftmost-first alternation means उपमहानगरपालिका is
     removed whole, not read as महानगरपालिका, which is exactly the nesting
     CLAUDE.md warns about.
  2. Chandrabindu folds to anusvara: अर्घाखाँची = अर्घाखांची.
  3. A half nasal before a stop folds to anusvara. Nepali writes the nasal
     before a consonant either way -- सङ्खुवासभा / संखुवासभा, कञ्चनपुर /
     कन्चनपुर -- and the anusvara form is the one both reduce to.
  4. Any remaining ङ folds to ंग. Sources split on whether a final velar
     nasal is written ङ or ङ्ग: मोरङ / मोरङ्ग, ताप्लेजुङ / ताप्लेजुंग. After
     rule 3 the ङ्ग form is already ंग, so the bare ङ is brought to match.
  5. Long and short i and u fold together: कालीकोट / कालिकोट,
     प्युठान / प्यूठान. Vowel length is the most common source disagreement
     in Nepali place names, and the scoped uniqueness test is what would
     catch it merging two real names.
  6. ब folds to व. Nepali pronounces them alike and writes them
     interchangeably in names -- बेलबारी / बेलवारी, बीरेन्द्रनगर /
     वीरेन्द्रनगर. Measured on 2026-12-15: it unifies 14 more places' source
     spellings and merges no two places in any scope.
  7. Spaces and punctuation go.

  Not folded: र्ह / ह्र (तेर्हथुम / तेह्रथुम) and word order (रुकुम पूर्व /
  पूर्वी रुकुम), which no rule covers without guessing; and श / ष / स, which
  would unify two more places but treats as equal letters that often are what
  tells two names apart.
#}
{% macro name_match_key_ne(column) %}
    regexp_replace(
    replace(
    replace(replace(
    replace(replace(
    regexp_replace(
    replace(
        regexp_replace(
            {{ clean_name(column) }},
            '\s*(उपमहानगरपालिका|महानगरपालिका|गाउँपालिका|गाउंपालिका|नगरपालिका|जिल्ला|प्रदेश)$',
            ''),
        'ँ', 'ं'),
    '[ङञणनम]्([क-म])', 'ं\1', 'g'),
    'ङ्', 'ं'), 'ङ', 'ंग'),
    'ी', 'ि'), 'ू', 'ु'), 'ब', 'व'),
    '[^\x{0900}-\x{097F}0-9]|[।॥]', '', 'g')
{% endmacro %}


{% macro name_match_key(column, lang) %}
    case {{ lang }}
        when 'en' then {{ name_match_key_en(column) }}
        when 'ne' then {{ name_match_key_ne(column) }}
    end
{% endmacro %}
