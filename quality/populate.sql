insert into dataset_edition
select d.dataset_id, r.release_id, d.publisher_org_id, d.url, d.licence_id,
       d.retrieved, d.vintage
from datasets d cross join data_release r;

-- Use the fact's dataset even when the indicator catalog suggests another.
insert into point_lineage
select o.observation_id, h.revision, o.dataset_id, o.indicator_id, o.place_id,
       o.period_start, o.period_end, o.period_type, o.dimension_key, o.unit_id, o.status
from observations o
join ledger h on h.observation_id = o.observation_id and h.is_current;

-- Inventory only. The presence of a subgroup or a projection does not
-- authorize a headline. A null place stays unlocated.
create table series_coverage as
select l.dataset_id, l.indicator_id, p.place_type, p.admin_level,
       l.period_type, l.period_start, l.period_end, l.unit_id, l.status,
       l.dimension_key, count(distinct l.place_id) as places_covered,
       count(*) as observation_count
from point_lineage l left join places p on p.place_id = l.place_id
group by l.dataset_id, l.indicator_id, p.place_type, p.admin_level,
         l.period_type, l.period_start, l.period_end, l.unit_id, l.status, l.dimension_key;
