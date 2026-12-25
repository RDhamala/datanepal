"""The catalogue claims no reuse permission a publisher did not grant.

Until December 2026 `gov-open` and `nso-official-statistics` carried
commercial_ok and redistribution_ok as true, and all eighteen sources under
them read `commercial_reuse: permitted_with_attribution`, although none of
those publishers states a licence and NSO's census site says "All rights
reserved". DataNepal's decision to republish official aggregates with
attribution (ADR-0006) is its own; it grants a reuser nothing. Where nothing
was granted, the catalogue says "not stated", and every reader-facing note
says to ask before commercial use.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path

import pytest

from catalog.load import load_sources

ROOT = Path(__file__).resolve().parent.parent

# A publisher's own written terms that grant reuse without being a standard
# licence. Kept equal to STATED_TERMS in web/lib/licence.ts by a test below.
STATED_TERMS = {"adb-kidb-terms"}

PERMITTED = {"permitted", "permitted_with_attribution"}
ASK_FIRST = re.compile(r"Ask the \w+ before commercial use\.")


def _licences() -> dict[str, dict]:
    with (ROOT / "transform" / "seeds" / "seed_licences.csv").open() as handle:
        return {row["licence_id"]: row for row in csv.DictReader(handle)}


def _grants() -> set[str]:
    """Licences that grant reuse: a real licence (SPDX id) or stated terms."""
    return {lid for lid, row in _licences().items() if row["spdx_id"]} | STATED_TERMS


def _not_granted() -> list[dict]:
    return [s for s in load_sources().values() if s["licence_id"] not in _grants()]


def test_grants_match_the_website() -> None:
    text = (ROOT / "web" / "lib" / "licence.ts").read_text()
    open_block = re.search(r"OPEN_LICENCES[^=]*= new Set\(\[(.*?)\]\)", text, re.S)
    terms_block = re.search(r"STATED_TERMS[^=]*= new Map\(\[(.*?)\]\);", text, re.S)
    assert open_block and terms_block
    web_open = set(re.findall(r'"([a-z0-9.-]+)"', open_block.group(1)))
    web_terms = set(re.findall(r'\[\s*"([a-z0-9.-]+)"', terms_block.group(1)))
    assert web_open | web_terms == _grants()


@pytest.mark.parametrize("flag", ["commercial_ok", "redistribution_ok"])
def test_no_licence_without_a_grant_is_marked_permitted(flag: str) -> None:
    claimed = [
        lid
        for lid, row in _licences().items()
        if lid not in _grants() and row[flag] == "true"
    ]
    assert not claimed, f"{flag} is true for {claimed}, which grant nothing"


def test_no_source_without_a_grant_is_marked_commercially_permitted() -> None:
    claimed = [
        s["dataset_id"] for s in _not_granted() if s["commercial_reuse"] in PERMITTED
    ]
    assert not claimed, f"commercially permitted without a licence: {claimed}"


def test_every_source_without_a_grant_says_to_ask_first() -> None:
    missing = [
        s["dataset_id"]
        for s in _not_granted()
        if not any(ASK_FIRST.search(" ".join(c.split())) for c in s.get("caveats", []))
    ]
    assert not missing, f"no 'Ask ... before commercial use.' note: {missing}"


def test_the_sources_without_a_grant_are_the_ones_we_expect() -> None:
    # A guard on the guard: with nothing to check, the tests above would pass
    # by checking nothing. Eighteen sources had no grant in December 2026.
    assert len(_not_granted()) >= 18
