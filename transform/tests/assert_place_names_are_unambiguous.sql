{{ config(severity = 'error', error_if = '>0') }}

/*
  place_names is only worth having if a spelling can be looked up and land on
  one place. Three ways it could fail to:

  - A place shows two display names in one language, or a current place
    shows no English one. The site would pick one arbitrarily, or show none.
  - The display name disagrees with places. Two statements of "the name"
    drift unless one is checked against the other.
  - One source uses one spelling for two different current places, within
    the scope where that source's names are meant to be unique: nationally
    for provinces, districts and constituencies, and within the district and
    unit type for local units -- 22 local-unit names repeat across districts,
    and a name can repeat within a district across types. Protected areas are
    scoped by district too: COD-AB gives each district's part of a park its
    own P-code, so Chitawan National Park is four places in four districts,
    and the first run of this test found exactly that for five parks. A collision there
    means a join on that spelling would fan out, which is exactly the failure
    the census crosswalk was built to refuse.
  - The same, for match_key across all sources at once. The key exists to
    let one source's spelling find another's, so a key shared by two
    current places in the same scope means a folding rule merged two real
    names -- the failure a fuzzy matcher hides and this one reports.
*/

with n as (select * from {{ ref('place_names') }}),
-- Wards carry composed names and are not in place_names; see that model.
p as (select * from {{ ref('places') }} where is_current and place_type <> 'ward'),

display_counts as (
    select p.place_id, l.lang, count(n.name) as k
    from p cross join (values ('en'), ('ne')) l(lang)
    left join n on n.place_id = p.place_id and n.lang = l.lang and n.name_kind = 'display'
    group by 1, 2
)

select place_id as key, lang || ': ' || k || ' display names' as problem
from display_counts
where k > 1 or (lang = 'en' and k = 0)

union all
select n.place_id, 'display name disagrees with places'
from n inner join {{ ref('places') }} pl using (place_id)
where n.name_kind = 'display'
  and n.name <> case n.lang when 'en' then pl.name_en else pl.name_ne end

union all
select n.dataset_id || ' ' || n.lang || ' ' || n.name,
       'one spelling names ' || count(distinct n.place_id) || ' current places'
from n inner join p using (place_id)
group by
    n.dataset_id, n.lang, n.name, n.place_type,
    case when n.place_type in ('metropolitan', 'sub_metropolitan', 'municipality',
                               'rural_municipality', 'protected_area')
         then n.parent_place_id end
having count(distinct n.place_id) > 1

union all
select n.lang || ' key ' || n.match_key,
       'one match_key names ' || count(distinct n.place_id) || ' current places'
from n inner join p using (place_id)
group by
    n.lang, n.match_key, n.place_type,
    case when n.place_type in ('metropolitan', 'sub_metropolitan', 'municipality',
                               'rural_municipality', 'protected_area')
         then n.parent_place_id end
having count(distinct n.place_id) > 1
