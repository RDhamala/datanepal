"""Verify the normalized rows against two unmodified NSO workbooks, offline."""

import csv
import hashlib
import json
import sys
from pathlib import Path

from openpyxl import load_workbook

from census_social import COUNTS, SOURCE


def verify(individual: Path, household: Path) -> None:
    meta = json.loads(SOURCE.read_text())
    tables = {}
    for path, key in [(individual, "individual"), (household, "household")]:
        if hashlib.sha256(path.read_bytes()).hexdigest() != meta[key]["sha256"]:
            raise ValueError(f"Review changed {key} workbook before use")
        book = load_workbook(path, read_only=True, data_only=True)
        try:
            for name in meta[key]["tables"]:
                tables[name] = [None, *book[name].values]  # Excel row numbers start at one.
        finally:
            book.close()

    def clean(x):
        return x.strip() if isinstance(x, str) else x

    with COUNTS.open(encoding="utf-8") as stream:
        records = list(csv.DictReader(stream))
    for record in records:
        code = record["pcode"]
        if code == "NP":
            continue  # Computed from the seven province rows and tested in SQL.
        i, j, k = (int(record[key]) for key in ("household_row", "literacy_row", "absence_row"))
        pop = tables["GP_Indv_Table01"][i]
        lit = tables["GP_Indv_Table06"][j]
        away = tables["GP_Hhld_Table10"][k]
        label = record["source_label"]
        if len(code) == 9:
            key = (int(record["local_number"]), label)
            for row in (pop, tables["GP_Indv_Table06"][j-1], away):
                if tuple(map(clean, row[2:4])) != key:
                    raise ValueError(f"Wrong local label at {code}")
        elif len(code) == 6:
            for sheet, line in zip(tables.values(), (i, j, k), strict=True):
                if clean(sheet[line-1][1]) != label:
                    raise ValueError(f"Wrong district label at {code}")
        elif label != clean(pop[0]) or label != clean(away[0]):
            raise ValueError(f"Wrong province at {code}")
        expected = (pop[4], pop[5], lit[6], lit[7], away[6])
        fields = ("households", "population", "aged_5plus", "literate", "abroad")
        if lit[4] != 0 or expected != tuple(int(record[key]) for key in fields):
            raise ValueError(f"Source value mismatch at {code}")
    print(f"Verified {len(records)-1} source rows per table")


if __name__ == "__main__":
    verify(Path(sys.argv[1]), Path(sys.argv[2]))
