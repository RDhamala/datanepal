"""The constituency projection publishes the winner's name and nothing else
about any candidate. See docs/adr/0010.

Every fixture row carries the personal fields ECN's files carry, filled with
sentinel values; the tests assert none of those values reaches the output in
any form, and that the output's keys are exactly the allowlist.
"""

from __future__ import annotations

import json

import pytest

from ingestion.sources.ecn_hor import (
    CONSTITUENCY_ROW_KEYS,
    INDEPENDENT_PARTY_ID,
    INDEPENDENT_PARTY_NAME_NE,
    project_constituency,
)

PERSONAL_FIELDS = {
    "FATHER_NAME": "SENTINEL-FATHER",
    "SPOUCE_NAME": "SENTINEL-SPOUSE",
    "ADDRESS": "SENTINEL-ADDRESS",
    "DOB": "SENTINEL-DOB",
    "Age": 4242,
    "Gender": "SENTINEL-GENDER",
    "CTZDIST": "SENTINEL-CITIZENSHIP",
    "QUALIFICATION": "SENTINEL-EDUCATION",
    "NAMEOFINST": "SENTINEL-INSTITUTION",
    "EXPERIENCE": "SENTINEL-EXPERIENCE",
    "OTHERDETAILS": "SENTINEL-OTHER",
    "Samudaya": "SENTINEL-COMMUNITY",
    "CandidateID": 987654321,
}


def candidate(name, party, symbol, votes, elected=False, **extra):
    return {
        "CandidateName": name,
        "PoliticalPartyName": party,
        "SymbolID": symbol,
        "TotalVoteReceived": votes,
        "Remarks": "Elected" if elected else None,
        **PERSONAL_FIELDS,
        **extra,
    }


def contest():
    return [
        candidate("WINNER-NAME", "दल क", 2598, 13962, elected=True),
        candidate("LOSER-ONE", "दल ख", 2583, 11711),
        candidate("LOSER-TWO", INDEPENDENT_PARTY_NAME_NE, 9001, 300),
        candidate("LOSER-THREE", INDEPENDENT_PARTY_NAME_NE, 9002, 200),
        # A field the source might add one day: dropped by default.
        candidate("LOSER-FOUR", "दल ग", 2557, 50, NEW_FIELD="SENTINEL-NEW"),
    ]


def test_output_keys_are_exactly_the_allowlist():
    for row in project_constituency(contest(), 1, 1):
        assert set(row) == CONSTITUENCY_ROW_KEYS


def test_no_personal_value_survives_in_any_form():
    blob = json.dumps(project_constituency(contest(), 1, 1), ensure_ascii=False)
    for value in [*PERSONAL_FIELDS.values(), "SENTINEL-NEW"]:
        assert str(value) not in blob
    for loser in ("LOSER-ONE", "LOSER-TWO", "LOSER-THREE", "LOSER-FOUR"):
        assert loser not in blob


def test_only_the_elected_row_carries_a_name():
    rows = project_constituency(contest(), 1, 1)
    named = [r for r in rows if r["member_name_ne"] is not None]
    assert len(named) == 1
    assert named[0]["elected"] is True
    assert named[0]["member_name_ne"] == "WINNER-NAME"
    assert named[0]["party_id"] == "party_2598"


def test_independents_are_summed_under_one_member():
    rows = {r["party_id"]: r for r in project_constituency(contest(), 1, 1)}
    assert rows[INDEPENDENT_PARTY_ID]["votes"] == 500
    assert rows[INDEPENDENT_PARTY_ID]["member_name_ne"] is None
    assert sum(r["votes"] for r in rows.values()) == 13962 + 11711 + 300 + 200 + 50


def test_an_undeclared_seat_fails():
    rows = contest()
    rows[0]["Remarks"] = None
    with pytest.raises(ValueError, match="expected exactly 1"):
        project_constituency(rows, 1, 1)


def test_two_winners_fail():
    rows = contest()
    rows[1]["Remarks"] = "Elected"
    with pytest.raises(ValueError, match="expected exactly 1"):
        project_constituency(rows, 1, 1)


def test_a_winner_without_the_most_votes_fails():
    rows = contest()
    rows[0]["TotalVoteReceived"] = 10
    with pytest.raises(ValueError, match="most votes"):
        project_constituency(rows, 1, 1)
