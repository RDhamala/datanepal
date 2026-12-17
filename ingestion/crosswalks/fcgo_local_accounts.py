"""Check transform/seeds/fcgo_local_account_crosswalk.csv against FCGO's statement.

Schedule 4.1 of FCGO's consolidated financial statement (each local
government's own account) numbers its rows 1..753 and prints a name and a
district, but no code, and its text layer garbles the names -- differently
from the federal ledger's, and from page to page -- so no name can be joined.
The seed maps each (fiscal year, serial) to the MoF budget code, which
mof_budget_code_crosswalk then takes to a P-code.

The seed was built once and is committed. This script re-derives every part of
it that can be derived mechanically, and fails if the seed disagrees:

1. `amount`: the row's "grants received from the federal government" equals,
   to the rupee, the amount annex 2.12 of the same statement shows as
   released to exactly one code. Two tables of one statement agreeing on a
   figure with paisa is a key, not a resemblance.
2. `elimination`: rows are printed in district blocks; a block's district is
   the district of its `amount` rows, and where one row and one code of that
   district remain, they pair.

The other rows are `reviewed`: read by eye against the spine's name, within
their district, and each carries a note giving the printed name and the gap
between grants received and released. This script checks only that each
reviewed code lies in its block's district; `--show-reviewed` prints them.
In 2081/82 the reviewed rows are 46: ten districts with two to four left
over, and all of Bajhang and Darchula, whose grants received sit a little
below the ledger's release for every unit (Saipal: exactly Rs 800,000).

    python -m ingestion.crosswalks.fcgo_local_accounts [--pdf PATH] [--show-reviewed]

Without --pdf it makes one request to the GIWMS CDN.
"""

from __future__ import annotations

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

from ingestion import http
from ingestion.sources.fcgo_statements import (
    STATEMENTS,
    Account,
    Row,
    _pages,
    parse,
    parse_accounts,
)

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "transform" / "seeds" / "fcgo_local_account_crosswalk.csv"
MOF = ROOT / "transform" / "seeds" / "mof_budget_code_crosswalk.csv"
FISCAL_YEAR = "2081/82"


def derive(
    accounts: list[Account], releases: list[Row], district_of: dict[str, str]
) -> tuple[dict[int, str], dict[int, str], list[tuple[str | None, list[int]]]]:
    """(mechanical matches, their methods, blocks with their district)."""
    released = {r.code: r["released"] for r in releases}
    match: dict[int, str] = {}
    method: dict[int, str] = {}
    for a in accounts:
        hits = [c for c, v in released.items() if abs(v - a.values["federal_grants"]) < 1]
        if len(hits) == 1:
            match[a.serial], method[a.serial] = hits[0], "amount"
    repeated = [c for c, n in Counter(match.values()).items() if n > 1]
    if repeated:
        raise ValueError(f"codes matched by amount more than once: {repeated}")

    blocks: list[list[int]] = []
    previous = None
    for a in accounts:
        if a.district_text != previous:
            blocks.append([])
            previous = a.district_text
        blocks[-1].append(a.serial)

    used = set(match.values())
    with_district: list[tuple[str | None, list[int]]] = []
    for block in blocks:
        districts = Counter(district_of[match[s]] for s in block if s in match)
        if len(districts) > 1:
            raise ValueError(f"block from row {block[0]} spans districts {dict(districts)}")
        district = next(iter(districts), None)
        with_district.append((district, block))
        rows_left = [s for s in block if s not in match]
        codes_left = [c for c in released if district_of[c] == district and c not in used]
        if district and len(rows_left) == 1 and len(codes_left) == 1:
            match[rows_left[0]], method[rows_left[0]] = codes_left[0], "elimination"
            used.add(codes_left[0])
    return match, method, with_district


def check(seed: list[dict[str, str]], accounts, releases, district_of) -> list[str]:
    problems: list[str] = []
    match, method, blocks = derive(accounts, releases, district_of)
    by_serial = {int(r["serial"]): r for r in seed if r["fiscal_year"] == FISCAL_YEAR}
    if sorted(by_serial) != [a.serial for a in accounts]:
        problems.append("seed serials differ from the schedule's")
    if len({r["budget_code"] for r in by_serial.values()}) != len(by_serial):
        problems.append("a budget code appears twice in the seed")
    for serial, code in match.items():
        row = by_serial.get(serial)
        if row is None or row["budget_code"] != code or row["method"] != method[serial]:
            problems.append(f"row {serial}: derived {code} by {method[serial]}, seed has {row}")
    for serial, row in by_serial.items():
        if serial not in match and row["method"] != "reviewed":
            problems.append(f"row {serial}: seed says {row['method']}, nothing derives it")
    # Reviewed rows: the code must lie in its block's district. A block with no
    # mechanical anchor takes its district from its reviewed rows, which must
    # then agree with each other.
    for district, block in blocks:
        reviewed = [by_serial[s] for s in block if by_serial[s]["method"] == "reviewed"]
        found = {district_of[r["budget_code"]] for r in reviewed}
        if district:
            found.discard(district)
            if found:
                problems.append(f"block from row {block[0]}: reviewed codes outside {district}")
        elif len(found) > 1:
            problems.append(f"block from row {block[0]}: reviewed codes span {found}")
    return problems


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--pdf", type=Path, help="a local copy of the statement")
    ap.add_argument("--show-reviewed", action="store_true")
    args = ap.parse_args(argv)

    data = (
        args.pdf.read_bytes()
        if args.pdf
        else http.get(STATEMENTS[FISCAL_YEAR], what="FCGO statement", timeout=300).content
    )
    pages = _pages(data)
    accounts, releases = parse_accounts(pages), parse(pages)
    with MOF.open() as f:
        district_of = {r["budget_code"]: r["ocha_pcode"][:6] for r in csv.DictReader(f)}
    with SEED.open() as f:
        seed = list(csv.DictReader(f))

    problems = check(seed, accounts, releases, district_of)
    counts = Counter(r["method"] for r in seed)
    if args.show_reviewed:
        for r in seed:
            if r["method"] == "reviewed":
                print(f"{int(r['serial']):4d} {r['budget_code']}  {r['note']}")
    if problems:
        print(f"{len(problems)} problems:", *problems[:20], sep="\n  ", file=sys.stderr)
        return 1
    print(f"fcgo_local_account_crosswalk agrees with the statement: {dict(counts)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
