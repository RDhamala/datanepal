"""The budget panels link each fiscal year's own PDF (audit F5).

web/lib/budget-documents.ts copies the connectors' URL tables so a page can
link the exact file. A connector moving to a new upload would leave the page
linking the old one, silently; this keeps the two in step.
"""

import re
from pathlib import Path

from ingestion.sources.fcgo_statements import STATEMENTS
from ingestion.sources.mof_transfers import BOOKS

TS = Path(__file__).resolve().parents[1] / "web" / "lib" / "budget-documents.ts"


def _table(name: str) -> dict[str, str]:
    body = re.search(rf"export const {name}[^=]*= \{{(.*?)\}};", TS.read_text(), re.S)
    assert body, name
    return dict(re.findall(r'"FY ([0-9/]+)":\s*"([^"]+)"', body.group(1)))


def test_mof_books_match_the_connector():
    assert _table("MOF_BOOKS") == BOOKS


def test_fcgo_statements_match_the_connector():
    assert _table("FCGO_STATEMENTS") == STATEMENTS


SQL = (
    Path(__file__).resolve().parents[1]
    / "transform"
    / "tests"
    / "assert_mof_allocations_agree_with_fcgo.sql"
)
BUDGET_TS = TS.parent / "budget.ts"


def test_allocation_disagreements_match_the_dbt_allowlist():
    """A disagreement the build allows must be one the page explains, and back."""
    in_sql = set(
        re.findall(r"ocha_pcode = '(NP\d+)' and fiscal_year = '([0-9/]+)'", SQL.read_text())
    )
    block = re.search(r"ALLOCATION_DISAGREEMENTS.*?\] = \[(.*?)\];", BUDGET_TS.read_text(), re.S)
    assert block
    in_ts = set(re.findall(r'pcode: "(NP\d+)",\s*label: "FY ([0-9/]+)"', block.group(1)))
    assert in_sql == in_ts
    assert in_sql  # Phungling 2081/82 at least
