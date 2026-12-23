{{ config(severity = 'error', error_if = '>0') }}

/*
  NRB's exports, imports and trade balance must equal the copy of them ADB
  collects from NRB, year for year.

  ADB's copy was the published one until NRB's own workbooks, a year fresher
  and split by partner and goods, replaced it. It is still fetched for this:
  a second route to the same figures catches a shifted row or a change of unit
  that every check inside NRB's files would agree with.

  Tolerance Rs 1 million; the largest gap today is Rs 0.46 million, in 2069/70,
  and Rs 0.10 million in the published years, on trade of over a million. At least 8 years of each series must be compared, so a
  join that matched nothing cannot pass.
*/

with adb as (
    select
        fiscal_year,
        case adb_code
            when 'TXG_FOB_XDC' then 'exports'
            when 'TMG_CIF_XDC' then 'imports'
            when 'TGB_XDC' then 'balance'
        end                             as flow,
        value / 1e6                     as adb_mn
    from {{ ref('stg_adb__kidb') }}
    where adb_code in ('TXG_FOB_XDC', 'TMG_CIF_XDC', 'TGB_XDC')
),
compared as (
    select flow, fiscal_year, adb_mn, n.value_mn_npr as nrb_mn
    from adb
    inner join {{ ref('stg_nrb__foreign_trade') }} n using (flow, fiscal_year)
    where n.trade_partner = 'all' and n.goods_group = 'all'
)

select flow || ' ' || fiscal_year as key, 'ADB ' || adb_mn || ' vs NRB ' || nrb_mn as problem
from compared
where abs(adb_mn - nrb_mn) > 1

union all
select f.flow, 'only ' || count(c.flow) || ' fiscal years compared, expected at least 8'
from (values ('exports'), ('imports'), ('balance')) f(flow)
left join compared c using (flow)
group by f.flow having count(c.flow) < 8
