"""Reconcile the NSO retrospective population table before serving any history."""

import csv
import hashlib
import json
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent / "quality"
COUNTS = ROOT / "census_population.csv"
REPORT = ROOT / "census_population.json"


def add_history(db: duckdb.DuckDBPyConnection, counts: Path = COUNTS) -> None:
    """Run during index construction while the places view is attached."""
    meta = json.loads(REPORT.read_text())
    if meta["contains_personal_data"] is not False:
        raise ValueError("Expected aggregate population counts")
    digest = hashlib.sha256(REPORT.read_bytes() + b"\0" + counts.read_bytes()).hexdigest()
    db.execute("""
        create table census_comparison (
            ocha_pcode varchar primary key,
            source_label varchar unique not null,
            display_name varchar unique not null,
            pop_2011 bigint not null check (pop_2011 > 0),
            pop_2021 bigint not null check (pop_2021 > 0)
        )
    """)
    with counts.open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    db.executemany(
        "insert into census_comparison values (?, ?, ?, ?, ?)",
        [
            (r["ocha_pcode"], r["source_label"], r["display_name"],
             int(r["pop_2011"]), int(r["pop_2021"]))
            for r in rows
        ],
    )
    db.execute("""
        create table census_places as
        select p.place_id, p.parent_place_id, p.admin_level, c.*,
               s.observation_id as anchor_id, s.revision as anchor_revision,
               s.amount as anchor_count
        from census_comparison c
        join places p on p.ocha_pcode = c.ocha_pcode and p.name_en = c.display_name
                     and p.is_current and p.admin_level between 0 and 2
        left join series_history s on s.place_id = p.place_id and s.series_id = 'population'
             and s.period_start = date '2021-11-25' and s.status = 'actual'
    """)
    levels = db.execute("""
        select admin_level, count(*), count(distinct place_id), count(distinct ocha_pcode)
        from census_places group by admin_level order by admin_level
    """).fetchall()
    if len(rows) != 85 or levels != [(0, 1, 1, 1), (1, 7, 7, 7), (2, 77, 77, 77)]:
        raise ValueError(f"Invalid census place crosswalk {levels}")
    errors = db.execute("""
        select ocha_pcode from census_places
        where anchor_count is distinct from pop_2021
           or (admin_level = 0 and (pop_2011 <> 26494504 or pop_2021 <> 29164578))
        union all
        select p.ocha_pcode from census_places p
        left join census_places c on c.parent_place_id = p.place_id
            and c.admin_level = p.admin_level + 1
        where p.admin_level in (0, 1)
        group by p.ocha_pcode, p.pop_2011, p.pop_2021
        having sum(c.pop_2011) is distinct from p.pop_2011
            or sum(c.pop_2021) is distinct from p.pop_2021
    """).fetchall()
    if errors:
        raise ValueError(f"Census population mismatch at {errors}")

    db.execute("""
        create table census_source as
        select ? as dataset_id, ? as publisher, ? as title, ? as vintage, ? as source_url,
               ? as licence_id, ? as geography, ? as district_table, ? as summary_table,
               ? as source_digest
    """, [meta["dataset_id"], meta["publisher"], meta["title"], meta["vintage"],
          meta["source_url"], meta["licence_id"], meta["geography"], meta["district"],
          meta["national_and_provincial"], digest])
    db.execute("""
        create view census_population_history as
        select p.place_id, p.admin_level, p.display_name, p.source_label, p.ocha_pcode,
               y.census_year, 'population' as indicator_id, 'persons' as unit_id,
               'actual' as status, 'census' as measure_type,
               case when y.census_year = 2011 then p.pop_2011 else p.pop_2021 end as amount,
               case when y.census_year = 2021 then p.pop_2021 - p.pop_2011 end as change_count,
               case when y.census_year = 2021 then
                   100.0 * (p.pop_2021 - p.pop_2011) / p.pop_2011 end as change_pct,
               case when p.admin_level = 2 then s.district_table
                    else s.summary_table end as source_table,
               s.dataset_id, s.publisher, s.title, s.vintage, s.source_url, s.licence_id,
               s.geography, s.source_digest, r.release_id,
               case when y.census_year = 2021 then p.anchor_id end as observation_id,
               case when y.census_year = 2021 then p.anchor_revision end as revision
        from census_places p cross join census_source s cross join data_release r
        cross join (values (2011), (2021)) y(census_year)
    """)
