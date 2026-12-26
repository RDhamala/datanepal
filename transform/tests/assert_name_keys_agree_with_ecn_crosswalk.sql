{{ config(severity = 'error', error_if = '>0') }}

/*
  The Nepali folding rules in macros/names.sql, checked against something
  that does not use names at all.

  ECN's 77 district names reach the spine through ecn_district_crosswalk,
  which was built from polygons. Each ECN name is folded to a match_key and
  looked up among every other source's spellings of current districts. The
  lookup must land on exactly the district the geometry chose. Two
  independent methods agreeing on 74 of 77 is the evidence that the rules
  fold real variants together and nothing else.

  The other three are named below, each with what no rule covers. The list
  is checked in both directions: a district outside it that fails to
  resolve, or resolves somewhere else, fails; so does a listed district that
  starts resolving, so the list cannot go stale.
*/

with exceptions(ocha_pcode, reason) as (
    values
        ('NP0108', 'ECN तेर्हथुम, Wikidata तेह्रथुम: र्ह against ह्र, which no rule folds'),
        ('NP0552', 'ECN रुकुम पूर्व, Wikidata पूर्वी रुकुम: word order and पूर्व/पूर्वी'),
        ('NP0652', 'ECN रुकुम पश्चिम, Wikidata पश्चिमी रुकुम: word order and पश्चिम/पश्चिमी')
),

ecn as (
    select x.ocha_pcode, n.match_key
    from {{ ref('place_names') }} n
    inner join {{ ref('places') }} p using (place_id)
    inner join {{ ref('ecn_district_crosswalk') }} x on x.ocha_pcode = p.ocha_pcode
    where n.dataset_id = 'ecn-hor-2026' and n.lang = 'ne' and p.place_type = 'district'
),

others as (
    select distinct p.ocha_pcode, n.match_key
    from {{ ref('place_names') }} n
    inner join {{ ref('places') }} p using (place_id)
    where n.dataset_id <> 'ecn-hor-2026' and n.lang = 'ne'
      and p.place_type = 'district' and p.is_current
),

resolved as (
    select e.ocha_pcode as expected, list(distinct o.ocha_pcode) as found
    from ecn e
    left join others o using (match_key)
    group by 1
)

select r.expected, r.found, 'resolves to ' || cast(r.found as varchar) || ' by name' as problem
from resolved r
left join exceptions x on x.ocha_pcode = r.expected
where x.ocha_pcode is null
  and (len(list_filter(r.found, f -> f is not null)) <> 1 or r.found[1] <> r.expected)

union all
select r.expected, r.found, 'listed as an exception but now resolves: ' || x.reason
from resolved r
inner join exceptions x on x.ocha_pcode = r.expected
where list_contains(r.found, r.expected)
