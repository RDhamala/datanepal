create view social_errors as
select 'geography' as problem, 'all' as code
from social_counts
having count(*) <> 838 or count(distinct place_id) <> 838 or count(distinct pcode) <> 838
    or count(*) filter (where admin_level = 3) <> 753
    or count(*) filter (where admin_level = 2) <> 77
    or count(*) filter (where admin_level = 1) <> 7
    or count(*) filter (where admin_level = 0) <> 1
union all
select 'local key', min(pcode) from social_counts where admin_level = 3
group by parent_place_id, local_number having count(*) <> 1 or local_number is null
union all
select 'invalid count or source', pcode from social_counts
where households is null or households <= 0 or population is null or population < households
   or aged_5plus is null or aged_5plus <= 0 or aged_5plus > population
   or literate is null or literate < 0 or literate > aged_5plus or abroad is null or abroad < 0
   or source_label is null
   or (admin_level > 0 and (household_row is null or literacy_row is null or absence_row is null))
   or (admin_level <> 2 and (institution_households <> 0 or institution_population <> 0
       or institution_5plus <> 0 or institution_literate <> 0))
union all
select '2011 population', a.pcode from social_counts a
left join census_places c using (place_id)
where a.admin_level < 3 and a.population is distinct from c.pop_2011
union all
select 'national controls', pcode from social_counts
where admin_level = 0 and (households <> 5427302 or aged_5plus <> 23926541
    or literate <> 15777786 or abroad <> 1921494)
union all
select 'child totals', p.pcode from social_counts p
left join social_counts c on c.parent_place_id = p.place_id and c.admin_level = p.admin_level + 1
where p.admin_level < 3
group by p.pcode
having sum(c.households) is distinct from max(p.households - p.institution_households)
    or sum(c.population) is distinct from max(p.population - p.institution_population)
    or sum(c.aged_5plus) is distinct from max(p.aged_5plus - p.institution_5plus)
    or sum(c.literate) is distinct from max(p.literate - p.institution_literate)
    or sum(c.abroad) is distinct from max(p.abroad)
union all
select '2021 anchor', c.pcode from social_counts c left join social_anchors s using (place_id)
group by c.pcode having count(*) <> 5 or count(distinct s.indicator_id) <> 5
    or count(s.amount) <> 5 or count(*) filter (where s.status = 'actual') <> 5;
