.PHONY: help setup catalog ingest snapshots data build revisions publish release-index check lint clean all

DBT := cd transform && ../.venv/bin/dbt
PY  := .venv/bin/python

help:
	@echo "setup      Install dependencies and dbt packages"
	@echo "catalog    Project catalog YAML into dbt seeds"
	@echo "ingest     Run all source connectors, and rewrite their snapshots"
	@echo "snapshots  Re-ingest the slow sources live and rewrite their CI snapshots"
	@echo "data       Rebuild publish/dist from the committed source copies, offline"
	@echo "build      dbt seed + run + test"
	@echo "revisions  Fold the current build into revision history"
	@echo "publish    Export and validate published tables"
	@echo "release-index  Validate publish/dist and rebuild warehouse/release.duckdb"
	@echo "all        catalog -> ingest -> build -> revisions -> publish"
	@echo "check      Lint and test both sides"
	@echo "clean      Remove the warehouse, dbt target, and published output"

setup:
	uv sync --locked --extra dev --python 3.12
	$(DBT) deps

# Provenance has one source of truth: catalog/. This projects it into seeds so
# dbt can join against it. Must run before build.
catalog:
	$(PY) -m catalog.sync_seeds

# Writes ingestion/snapshots/raw/ too. Commit it with publish/dist after a
# refresh by hand: it is what the monthly refresh falls back to when a source
# is down, and publish.retrieval stops one that would publish an older copy.
ingest:
	$(PY) -m ingestion.run --all --write-snapshots

# CI replays census, FCGO/MoF and Wikidata names from ingestion/snapshots/raw/
# rather than the network (see ingestion/snapshot.py). After editing one of
# those connectors, run this and commit the result: CI ingests the edited
# source live to test the edit, and then tests/test_snapshot.py fails until
# the snapshot matches the code, so a stale copy cannot reach main.
snapshots:
	for s in fcgo_statements mof_transfers nso_census nso_wards wikidata_names; do \
		$(PY) -m ingestion.run --source $$s --write-snapshots || exit 1; \
	done

# Everything the site publishes, from what is committed: about a minute and no
# network. CI builds what it publishes this way. Commit any history/ files it
# writes: they are the record of figures the site has not published before.
data:
	$(PY) -m ingestion.run --all --replay
	$(MAKE) build revisions publish

# --full-refresh: a seed whose columns changed is otherwise truncated and
# refilled in its old shape, and the first model to read the new column fails
# with a binder error naming the table alias, not the column. CI and the
# refresh start from an empty warehouse and never see it; every local
# warehouse does. Seeds are small, so reloading them all costs nothing.
build: catalog
	$(DBT) seed --full-refresh
	$(DBT) run
	$(DBT) test

# Append-only. Never overwrites a prior value; see docs/adr/0004.
revisions:
	$(PY) -m publish.revisions

publish:
	$(PY) -m publish.export
	$(PY) -m release_index

release-index:
	$(PY) -m release_index

all: catalog ingest build revisions publish

check:
	.venv/bin/ruff check .
	$(PY) -m tests.check_catalog
	$(PY) -m pytest -q
	cd web && npm run check

lint:
	.venv/bin/ruff check .

clean:
	rm -rf warehouse transform/target transform/logs publish/dist web/out web/.next
