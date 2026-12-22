-- Only the explicit district-qualified crosswalk can resolve a local row.
-- Materialize first so the index has no dependency on the checkout.
create table social_counts as
select a.*, p.place_id, p.admin_level, p.parent_place_id
from social_file a
left join places p on p.ocha_pcode = a.pcode and p.name_en = a.display_name
    and p.is_current and p.admin_level between 0 and 3;

create table social_publisher as
select publisher_name_en from datasets where dataset_id = 'nso-nphc-2021';

create table social_anchors as
select s.place_id, s.indicator_id, s.amount, s.observation_id, s.revision, s.status,
       s.unit_id, s.dataset_id, s.publisher_org_id, s.source_url, s.licence_id, s.vintage
from series_history s
where s.series_id in ('households', 'households_local', 'absent_population_abroad',
                      'population_5plus', 'literate_population', 'literacy_rate')
  and s.dataset_id = 'nso-nphc-2021' and s.period_start = date '2021-11-25';

-- Rates are calculated before rounding. The national 2011 row is the sum
-- of the seven province rows in each workbook. Row references are one-based.
create view census_social_history as
with paired as (
    select c.place_id, c.pcode, c.admin_level, c.display_name, c.source_label, c.local_number,
           s.indicator_id, s.unit_id, s.amount as current_amount, s.observation_id, s.revision,
           s.dataset_id, s.publisher_org_id, s.source_url, s.licence_id, s.vintage,
           case s.indicator_id
             when 'households' then c.households
             when 'absent_population_abroad' then c.abroad
             when 'population_5plus' then c.aged_5plus
             when 'literate_population' then c.literate
             when 'literacy_rate' then 100.0 * c.literate / nullif(c.aged_5plus, 0)
           end as old_amount,
           case s.indicator_id when 'households' then 'GP_Indv_Table01'
                when 'absent_population_abroad' then 'GP_Hhld_Table10'
                else 'GP_Indv_Table06' end as sheet,
           case s.indicator_id when 'households' then c.household_row
                when 'absent_population_abroad' then c.absence_row
                else c.literacy_row end as sheet_row
    from social_counts c join social_anchors s using (place_id)
)
select a.place_id, a.pcode, a.admin_level, a.display_name, a.indicator_id, a.unit_id,
       y.census_year, 'actual' as status, 'census' as measure_type,
       if(y.old, a.old_amount, a.current_amount) as amount,
       if(y.old, null, a.current_amount - a.old_amount) as absolute_change,
       if(a.indicator_id = 'literacy_rate', 'percentage_points', a.unit_id) as change_unit,
       case when not y.old and a.old_amount > 0 then
           100.0 * (a.current_amount - a.old_amount) / a.old_amount end as relative_change_pct,
       if(y.old, m.dataset_id, a.dataset_id) as dataset_id,
       if(y.old, m.publisher, e.publisher_name_en) as publisher,
       if(y.old, m.vintage, a.vintage) as vintage,
       if(y.old, m.licence_id, a.licence_id) as licence_id,
       if(y.old, if(a.indicator_id = 'absent_population_abroad', m.household_url,
                     m.individual_url), a.source_url) as source_url,
       if(y.old, a.sheet, null) as source_sheet,
       if(y.old, a.sheet_row, null) as source_row,
       if(y.old, a.source_label, null) as source_label,
       if(y.old, a.local_number, null) as local_number,
       if(y.old, null, a.observation_id) as observation_id,
       if(y.old, null, a.revision) as revision,
       m.geography, m.source_digest as comparison_digest, r.release_id
from paired a cross join social_source m cross join data_release r
cross join (values (2011, true), (2021, false)) y(census_year, old)
cross join social_publisher e;
