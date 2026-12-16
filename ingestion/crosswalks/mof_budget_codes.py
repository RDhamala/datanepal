"""Check transform/seeds/mof_budget_code_crosswalk.csv against MoF's own book.

The Ministry of Finance keys each local government by an eight-digit code
(801, province, kind, sequence). The sequence follows the old CBS district
order rather than the COD one, so no positional rule reaches a P-code, and the
book's names are set in a legacy font that garbles conjuncts and the i-matra
(षडान#द for षडानन्द), so names cannot simply be read off.

The seed was built once and is committed. This script does not regenerate it;
it re-derives every part of it that can be derived mechanically, and fails if
the seed disagrees:

1. Every row of the book is parsed by its code, and its fourteen amounts must
   satisfy the book's own identities (equalization parts sum to the total,
   current plus capital to the grand total). A row that fails is a parse
   error, so nothing downstream is trusted.
2. Each code gets its district from the book's district subtotal rows. A block
   is accepted only where its count of each unit type equals a spine
   district's exactly; a block that runs two districts together (a subtotal
   lost at a page break) is split where the counts allow, and one split by
   page furniture is joined. The choice among splits is the one most
   consonant-skeleton anchors agree with, and every district must be used
   exactly once.
3. Within (district, type), a code whose Devanagari consonants equal exactly
   one spine unit's is a `name` row, and the last unit left is an
   `elimination` row. Methods are as the 2082/83 book settles them; the
   2081/82 book spells one name differently.

The seed's other 331 rows are `reviewed`: paired by reading the garbled name
within a group of two to eight units. This script checks only that they stay
inside their district and type; `--show-reviewed` prints them side by side for
a person to read.

    python -m ingestion.crosswalks.mof_budget_codes [--pdf PATH] [--show-reviewed]

Without --pdf it makes one request to MoF's CDN. It reads the warehouse
read-only for the spine's local units and their Nepali names.
"""

from __future__ import annotations

import argparse
import csv
import itertools
import sys
from collections import Counter, defaultdict
from pathlib import Path

import duckdb

from ingestion import http
from ingestion.sources.mof_transfers import BOOKS, Row, read_book, skeleton

ROOT = Path(__file__).resolve().parents[2]
WAREHOUSE = ROOT / "warehouse" / "datanepal.duckdb"
SEED = ROOT / "transform" / "seeds" / "mof_budget_code_crosswalk.csv"

# 2082/83. The 2081/82 book carries the same 753 codes and yields the same
# mapping; 2083/84's font has no text mapping and cannot be read.
BOOK_URL = BOOKS["2082/83"]


def kind(code: str) -> str:
    """The unit type a code states, grouped as the book groups them."""
    return "0" if code[5] == "0" else code[5]


def spine_kind(place_type: str) -> str:
    return {"metropolitan": "0", "sub_metropolitan": "0", "municipality": "1"}.get(
        place_type, "3"
    )


Spine = dict[str, tuple[str, str, str]]  # pcode -> (place_type, name_ne, district pcode)


def assign_districts(rows: list[Row], spine: Spine) -> dict[str, str]:
    sig: dict[str, Counter] = defaultdict(Counter)
    for ptype, _, district in spine.values():
        sig[district][spine_kind(ptype)] += 1
    index: dict[tuple, set[str]] = defaultdict(set)
    for pcode, (ptype, name, district) in spine.items():
        if name:
            index[(pcode[2:4], spine_kind(ptype), skeleton(name))].add(district)

    def anchors(code: str, name: str) -> set[str]:
        return index.get((code[3:5], kind(code), skeleton(name)), set())

    runs: list[list[Row]] = []
    for r in rows:
        if runs and runs[-1][0].header == r.header and runs[-1][0].code[3:5] == r.code[3:5]:
            runs[-1].append(r)
        else:
            runs.append([r])

    assigned: dict[str, str] = {}
    used: set[str] = set()
    i = 0
    while i < len(runs):
        province = runs[i][0].code[3:5]
        free = [d for d in sig if d[2:4] == province and d not in used]
        best = None
        for span in (1, 2):
            block = [r for run in runs[i : i + span] for r in run]
            if i + span > len(runs) or {r.code[3:5] for r in block} != {province}:
                continue
            for k in (1, 2, 3):
                for seq in itertools.permutations(free, k):
                    parts, pos = [], 0
                    for d in seq:
                        n = sum(sig[d].values())
                        parts.append((d, block[pos : pos + n]))
                        pos += n
                    if pos != len(block) or any(
                        Counter(kind(r.code) for r in part) != sig[d] for d, part in parts
                    ):
                        continue
                    score = sum(
                        (1 if d in a else -1)
                        for d, part in parts
                        for r in part
                        if len(a := anchors(r.code, r.name)) == 1
                    )
                    if best is None or score > best[0]:
                        best = (score, span, parts)
                if best:
                    break
            if best:
                break
        if best is None:
            raise ValueError(f"no district fits the block headed {runs[i][0].header!r}")
        _, span, parts = best
        for d, part in parts:
            used.add(d)
            assigned.update((r.code, d) for r in part)
        i += span
    if len(used) != len(sig):
        raise ValueError(f"{len(used)} districts assigned, expected {len(sig)}")
    return assigned


def mechanical_pairs(rows: list[Row], spine: Spine, districts: dict[str, str]) -> dict:
    """The rows a skeleton or elimination settles: code -> (pcode, method)."""
    names = {r.code: r.name for r in rows}
    codes_by: dict[tuple, list[str]] = defaultdict(list)
    units_by: dict[tuple, list[str]] = defaultdict(list)
    for r in rows:
        codes_by[(districts[r.code], kind(r.code))].append(r.code)
    for pcode, (ptype, _, district) in spine.items():
        units_by[(district, spine_kind(ptype))].append(pcode)
    out = {}
    for key, codes in codes_by.items():
        units = list(units_by[key])
        if len(units) != len(codes):
            raise ValueError(f"{key}: {len(codes)} codes for {len(units)} units")
        changed = True
        while changed:
            changed = False
            for c in list(codes):
                s = skeleton(names[c])
                hits = [u for u in units if spine[u][1] and skeleton(spine[u][1]) == s]
                twins = [x for x in codes if skeleton(names[x]) == s]
                if len(hits) == 1 and len(twins) == 1:
                    out[c] = (hits[0], "name")
                    codes.remove(c)
                    units.remove(hits[0])
                    changed = True
        if len(codes) == 1:
            out[codes[0]] = (units[0], "elimination")
    return out


def check(seed: dict[str, tuple[str, str]], rows: list[Row], spine: Spine) -> list[str]:
    districts = assign_districts(rows, spine)
    derived = mechanical_pairs(rows, spine, districts)
    problems = []
    if set(seed) != {r.code for r in rows}:
        problems.append("seed codes differ from the book's codes")
    for code, (pcode, method) in seed.items():
        if pcode not in spine:
            problems.append(f"{code}: {pcode} is not a current local unit")
            continue
        if spine[pcode][2] != districts.get(code):
            problems.append(f"{code}: seed district {spine[pcode][2]}, book {districts.get(code)}")
        if spine_kind(spine[pcode][0]) != kind(code):
            problems.append(f"{code}: type disagrees with {pcode}")
        if method in ("name", "elimination") and derived.get(code) != (pcode, method):
            problems.append(f"{code}: seed says {pcode} by {method}, derived {derived.get(code)}")
        if method == "reviewed" and code in derived:
            problems.append(f"{code}: marked reviewed but settles mechanically as {derived[code]}")
    return problems


def _spine() -> Spine:
    con = duckdb.connect(str(WAREHOUSE), read_only=True)
    try:
        rows = con.sql(
            """
            select l.ocha_pcode, l.place_type, coalesce(l.name_ne, ''), d.ocha_pcode
            from main_marts.places l
            join main_marts.places d on l.parent_place_id = d.place_id
            where l.admin_level = 3 and l.is_current
            """
        ).fetchall()
    finally:
        con.close()
    return {p: (t, n, d) for p, t, n, d in rows}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--pdf", type=Path, help="a local copy of the 2081/82 or 2082/83 book")
    ap.add_argument("--show-reviewed", action="store_true")
    args = ap.parse_args(argv)

    if args.pdf:
        data = args.pdf.read_bytes()
    else:
        data = http.get(BOOK_URL, what="MoF transfer book").content
    rows = read_book(data)
    spine = _spine()
    with SEED.open(newline="", encoding="utf-8") as f:
        seed = {r["budget_code"]: (r["ocha_pcode"], r["method"]) for r in csv.DictReader(f)}

    problems = check(seed, rows, spine)
    counts = Counter(m for _, m in seed.values())
    print(f"book: {len(rows)} codes, all amounts reconcile; seed: {dict(counts)}")
    if args.show_reviewed:
        names = {r.code: r.name for r in rows}
        for code, (pcode, method) in sorted(seed.items()):
            if method == "reviewed":
                print(f"{code}  {names[code]:<40}  {pcode}  {spine[pcode][1]}")
    for p in problems:
        print("PROBLEM", p, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
