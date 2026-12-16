"""Nepal House of Representatives election results, 2082 BS (2026) -- Election
Commission Nepal.

Source: https://result.election.gov.np/
Licence: gov-open (see catalog/sources/ecn-hor-2026.yml)

There is no documented public API. The results site is a legacy ASP.NET
application that loads its own data client-side from a JSON handler,
discovered by inspecting the page's own network requests rather than from any
published interface:

    GET /Handlers/SecureJson.ashx?file=JSONFiles/Election2082/Common/<name>.txt

The handler is gated by a same-origin CSRF check (an `x-csrf-token` header
that must echo a `CsrfToken` cookie set on first load), not real
authentication -- fetching the homepage once to receive that cookie, then
replaying it, is enough. This is `acquisition_method: undocumented_endpoint`
in the catalog for exactly that reason: found, not documented.

Nepal's House of Representatives is a mixed system: 165 directly-elected
(first-past-the-post) seats plus 110 proportional-representation seats, 275
total. The two files below expose two different, not-directly-comparable
facts:

  HoRPartyTop5.txt    seats WON per party in FPTP constituencies (complete:
                      every party's TotLead is 0, and the seats sum to 165)
  PRHoRPartyTop5.txt  votes RECEIVED per party in the PR ballot -- not seats

The actual PR seat allocation is not published through this endpoint, and
this connector does not compute one: Nepal's PR formula applies a 3% national
threshold and a remainder-based allocation, and reimplementing an electoral
law to derive a number is exactly the kind of confidently-wrong-if-wrong
figure this project avoids publishing (see CLAUDE.md's testing philosophy).
What ships here is only what the source states outright -- FPTP seats, and PR
vote counts / vote share -- not a total-seats number nobody actually
published.

Independents have no party list and so no PR entry; they are still real FPTP
winners, carried under a fixed `independent` party id rather than dropped.

Constituency results (`hor_2026_constituencies`)
-----------------------------------------------

The same handler serves one file per FPTP constituency,
`HOR/FPTP/HOR-{district}-{constituency}.json`, listed by
`HOR/Lookup/constituencies.json`. Each file is one row per *candidate*, and
alongside party, votes and the `Elected` marker every row carries the
candidate's family members' names, home address, date of birth, age,
citizenship district, education and community.

That is personal data, and docs/adr/0010 draws the line: the elected
candidate's name is published as the official result; nothing else about any
candidate is published or stored. So `project_constituency` builds its output
from an explicit allowlist of keys, in memory, before dlt sees anything --
a field ECN adds later is dropped by default, never published by default.
Losing candidates appear only as their party's votes. Several independents in
one constituency are summed under the single `independent` party member; a
party total is what this dataset publishes, not a per-candidate row.

ECN numbers districts in its own order, which is not the P-code order (ECN 5
is Sankhuwasabha; NP0105 is Morang). `ecn_districts` carries ECN's lookup so
the committed crosswalk (transform/seeds/ecn_district_crosswalk.csv) can be
tested against it.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from typing import Any

import dlt
import httpx

from ingestion import http

logger = logging.getLogger(__name__)

BASE = "https://result.election.gov.np"
HANDLER = f"{BASE}/Handlers/SecureJson.ashx"
FPTP_FILE = "JSONFiles/Election2082/Common/HoRPartyTop5.txt"
CONSTITUENCY_LOOKUP = "JSONFiles/Election2082/HOR/Lookup/constituencies.json"
DISTRICT_LOOKUP = "JSONFiles/Election2082/Local/Lookup/districts.json"
CONSTITUENCY_FILE = "JSONFiles/Election2082/HOR/FPTP/HOR-{district}-{constituency}.json"

# Fixed by the constitution: 165 FPTP constituencies across 77 districts.
EXPECTED_CONSTITUENCIES = 165
EXPECTED_DISTRICTS = 77

# How ECN marks an independent candidate in the per-constituency files. The
# national file uses SymbolID 0 instead; the elected-per-party reconciliation
# test (assert_hor_2026_constituency_winners_reconcile) is what proves the two
# conventions land on the same party member.
INDEPENDENT_PARTY_NAME_NE = "स्वतन्त्र"

# A pause between the ~165 constituency requests. The results site is a small
# government server and rate-limits: at 0.25s it answered 429 after about a
# hundred requests (2026-12-16). 1.5s makes the run about four minutes, which
# is nothing for a dataset fetched once a month.
REQUEST_PAUSE_SECONDS = 1.5
PR_FILE = "JSONFiles/Election2082/Common/PRHoRPartyTop5.txt"

# Every FPTP seat is expected to have a symbol id except the independent
# residual category, which the source itself marks with SymbolID 0.
INDEPENDENT_PARTY_ID = "independent"



def _party_id(symbol_id: int) -> str:
    if symbol_id == 0:
        return INDEPENDENT_PARTY_ID
    return f"party_{symbol_id}"


# The only keys a constituency output row may carry. Built up explicitly; a
# test asserts every yielded row has exactly these. See docs/adr/0010.
CONSTITUENCY_ROW_KEYS = frozenset(
    {
        "ecn_district_id",
        "constituency_no",
        "party_id",
        "party_name_ne",
        "votes",
        "elected",
        "member_name_ne",
    }
)


def project_constituency(
    rows: list[dict[str, Any]], ecn_district_id: int, constituency_no: int
) -> list[dict[str, Any]]:
    """Reduce one constituency's candidate rows to party totals.

    Reads only SymbolID, PoliticalPartyName, TotalVoteReceived and Remarks from
    each row, plus CandidateName on the one elected row. Every other field --
    family names, address, date of birth and the rest -- is never read, so it
    cannot reach the output. Raises if the file is not one complete contest.
    """
    if not rows:
        raise ValueError(f"HOR-{ecn_district_id}-{constituency_no}: no candidates")

    elected_rows = [r for r in rows if r.get("Remarks") == "Elected"]
    if len(elected_rows) != 1:
        raise ValueError(
            f"HOR-{ecn_district_id}-{constituency_no}: {len(elected_rows)} candidates "
            "marked Elected, expected exactly 1. Not publishing an undeclared seat."
        )
    winner = elected_rows[0]
    if winner["TotalVoteReceived"] < max(r["TotalVoteReceived"] for r in rows):
        raise ValueError(
            f"HOR-{ecn_district_id}-{constituency_no}: the Elected candidate does not "
            "have the most votes. The file is inconsistent; check it before loading."
        )

    parties: dict[str, dict[str, Any]] = {}
    for r in rows:
        name = (r.get("PoliticalPartyName") or "").strip()
        independent = name == INDEPENDENT_PARTY_NAME_NE or not r.get("SymbolID")
        party_id = INDEPENDENT_PARTY_ID if independent else _party_id(r["SymbolID"])
        entry = parties.setdefault(
            party_id,
            {
                "ecn_district_id": ecn_district_id,
                "constituency_no": constituency_no,
                "party_id": party_id,
                "party_name_ne": INDEPENDENT_PARTY_NAME_NE if independent else name,
                "votes": 0,
                "elected": False,
                "member_name_ne": None,
            },
        )
        entry["votes"] += int(r["TotalVoteReceived"])
        if r is winner:
            entry["elected"] = True
            # The one name published: the member who won the seat. ADR-0010.
            entry["member_name_ne"] = " ".join(str(r["CandidateName"]).split())

    return list(parties.values())


_UA = "datanepal-bot/0.1 (+https://github.com/RDhamala/datanepal)"


def _session(client: httpx.Client) -> str:
    """Load the results homepage once to receive the CSRF cookie the JSON
    handler checks against. Not authentication -- a same-origin check the
    client-side JS satisfies by reading its own cookie back."""
    http.client_get(client, BASE + "/", what="ECN results homepage (CSRF)")
    token = client.cookies.get("CsrfToken")
    if not token:
        raise ValueError("No CsrfToken cookie set by the results homepage; page may have changed.")
    return token


def _fetch_json(client: httpx.Client, token: str, file: str) -> list[dict[str, Any]]:
    # A retry re-sends the same CSRF token. If the token has expired the source
    # answers 4xx, which is not retryable here and surfaces as a real failure
    # rather than being masked by attempts that cannot succeed.
    payload = http.client_get_json(
        client,
        HANDLER,
        what=f"ECN {file}",
        params={"file": file},
        headers={
            "x-csrf-token": token,
            "x-requested-with": "XMLHttpRequest",
            "referer": BASE + "/",
        },
    )
    if not isinstance(payload, list):
        raise ValueError(f"Unexpected response shape for {file}: {payload!r}")
    return payload


@dlt.resource(name="hor_2026", write_disposition="replace")
def hor_2026() -> Iterator[dict[str, Any]]:
    """Yield one row per (party, result_type)."""
    with httpx.Client(timeout=30, follow_redirects=True, verify=http.verify()) as client:
        token = _session(client)
        fptp = _fetch_json(client, token, FPTP_FILE)
        pr = _fetch_json(client, token, PR_FILE)

    if not fptp or not pr:
        raise ValueError(f"Empty response: {len(fptp)} FPTP rows, {len(pr)} PR rows.")

    fptp_seats = sum(row["TotWin"] for row in fptp)
    if fptp_seats != 165:
        # The one externally known fact this connector can check itself
        # against: Nepal's constitution fixes FPTP seats at 165. A different
        # total means either an uncalled seat (TotLead > 0 somewhere) or a
        # changed response shape, not a result to publish quietly.
        undeclared = sum(row["TotLead"] for row in fptp)
        raise ValueError(
            f"FPTP seats sum to {fptp_seats}, not 165 ({undeclared} still shown as leading). "
            "Results may be incomplete; not publishing a partial count."
        )

    emitted = 0
    for row in fptp:
        party_id = _party_id(row["SymbolID"])
        emitted += 1
        yield {
            "result_type": "fptp_seats",
            "party_id": party_id,
            "party_name_ne": row["PoliticalPartyName"],
            "value": float(row["TotWin"]),
        }

    total_pr_votes = sum(row["TotalVoteReceived"] for row in pr)
    for row in pr:
        party_id = _party_id(row["SymbolID"])
        emitted += 1
        yield {
            "result_type": "pr_votes",
            "party_id": party_id,
            "party_name_ne": row["PoliticalPartyName"],
            "value": float(row["TotalVoteReceived"]),
        }
        emitted += 1
        yield {
            "result_type": "pr_vote_share_pct",
            "party_id": party_id,
            "party_name_ne": row["PoliticalPartyName"],
            "value": row["TotalVoteReceived"] / total_pr_votes * 100 if total_pr_votes else None,
        }

    logger.info(
        "ECN HoR 2026: %d FPTP parties (165 seats), %d PR parties (%d votes), %d rows",
        len(fptp),
        len(pr),
        total_pr_votes,
        emitted,
    )


@dlt.resource(name="ecn_districts", write_disposition="replace")
def ecn_districts() -> Iterator[dict[str, Any]]:
    """ECN's own district lookup: id, Nepali name, province. Public reference
    data, kept so the district crosswalk can be tested against its source."""
    with httpx.Client(timeout=30, follow_redirects=True, verify=http.verify()) as client:
        token = _session(client)
        districts = _fetch_json(client, token, DISTRICT_LOOKUP)

    real = [d for d in districts if d.get("parentId")]
    if len(real) != EXPECTED_DISTRICTS:
        raise ValueError(f"ECN district lookup has {len(real)} districts, expected 77.")
    for d in real:
        yield {
            "ecn_district_id": int(d["id"]),
            "name_ne": d["name"],
            "province_id": int(d["parentId"]),
        }


@dlt.resource(name="hor_2026_constituencies", write_disposition="replace")
def hor_2026_constituencies() -> Iterator[dict[str, Any]]:
    """Yield one row per (constituency, party): votes, and the elected member's
    name on the winning row only. Candidate rows never leave this function."""
    with httpx.Client(timeout=30, follow_redirects=True, verify=http.verify()) as client:
        token = _session(client)
        lookup = _fetch_json(client, token, CONSTITUENCY_LOOKUP)

        # The lookup lists district 77 twice (2 + 2), so its raw sum is 167.
        # Deduplicate on the district, and require the duplicates to agree.
        per_district: dict[int, int] = {}
        for entry in lookup:
            dist, n = int(entry["distId"]), int(entry["consts"])
            if per_district.setdefault(dist, n) != n:
                raise ValueError(f"ECN constituency lookup disagrees on district {dist}.")
        total = sum(per_district.values())
        if len(per_district) != EXPECTED_DISTRICTS or total != EXPECTED_CONSTITUENCIES:
            raise ValueError(
                f"ECN constituency lookup gives {total} constituencies in "
                f"{len(per_district)} districts; expected 165 in 77."
            )

        emitted = 0
        for dist in sorted(per_district):
            for n in range(1, per_district[dist] + 1):
                file = CONSTITUENCY_FILE.format(district=dist, constituency=n)
                rows = _fetch_json(client, token, file)
                projected = project_constituency(rows, dist, n)
                del rows  # nothing else from the candidate rows is kept
                for row in projected:
                    emitted += 1
                    yield row
                time.sleep(REQUEST_PAUSE_SECONDS)

    logger.info("ECN HoR 2026: %d constituencies, %d party rows", total, emitted)


@dlt.source(name="ecn_hor")
def ecn_hor_source():
    return [hor_2026(), ecn_districts(), hor_2026_constituencies()]
