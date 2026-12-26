# Reviewing a refresh PR

The refresh PR's diff is Parquet and a manifest. Read it as tables. Run from
the repository root with the project venv.

## 1. Get both sides

```bash
gh pr checkout <n> --repo RDhamala/datanepal --detach   # or fetch the branch
make data                                               # the refresh's side
git fetch origin live && mkdir -p "$SCRATCH/base"
for f in publish/dist/*.parquet publish/dist/manifest.json; do git show origin/live:$f > "$SCRATCH/base/$(basename $f)"; done
```

`$SCRATCH` is a scratch directory outside the repo, not `/tmp` shared with
other work.

## 2. Which tables actually changed

Byte differences are not changes; compare rows in both directions.

```python
import duckdb, glob, os, sys
base = sys.argv[1]
for a in sorted(glob.glob(f"{base}/*.parquet")):
    b = "publish/dist/" + os.path.basename(a)
    n = duckdb.sql(f"""select count(*) from (
        (select * from '{a}' except all select * from '{b}')
        union all
        (select * from '{b}' except all select * from '{a}'))""").fetchone()[0]
    if n:
        print(os.path.basename(a), n, "rows differ")
```

If a table's columns changed, `except all` errors -- compare `describe` output
first; a schema change in a refresh PR is a finding on its own.

## 3. Places must not move

```sql
select place_type, count(*) from 'publish/dist/places.parquet'
where is_current group by 1 order by 1;
-- 1 country, 7 province, 77 district, 6 + 11 + 276 + 460 local, 22 protected_area

-- identity must be stable across a COD-AB revision
select count(*) from 'BASE/places.parquet' a
full join 'publish/dist/places.parquet' b using (place_id)
where a.place_id is null or b.place_id is null
   or a.slug <> b.slug or a.name_en is distinct from b.name_en;   -- expect 0
```

## 4. What happened to observations

```sql
with a as (select * from 'BASE/observations.parquet'),
     b as (select * from 'publish/dist/observations.parquet')
select coalesce(a.dataset_id, b.dataset_id) dataset_id,
       count(*) filter (where a.observation_id is null)      added,
       count(*) filter (where b.observation_id is null)      removed,
       count(*) filter (where a.value_numeric is distinct from b.value_numeric
                          and a.observation_id is not null
                          and b.observation_id is not null)  revised
from a full join b using (observation_id)
group by 1 order by 1;
```

Expected: World Bank added and revised; census, election and projections zero.
Removed rows anywhere need an explanation before merge -- that is the shape of
a partial load.

## 5. Provenance moved with it

```bash
diff -u "$SCRATCH/base/manifest.json" publish/dist/manifest.json | grep -E '^[-+].*"(retrieved|vintage|time_coverage)"'
```

`retrieved` should be the refresh date for every source, and coverage should
reflect any new year. Both are derived at build time (`int_dataset_provenance`);
a refresh that leaves them unchanged did not load what it claims.
