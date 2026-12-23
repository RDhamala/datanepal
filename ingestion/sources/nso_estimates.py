"""Validate the NSO aggregate extracts as one batch before staging any row.

Annexes C1 and C2 use their own reference populations. Never back-calculate
their rates from a place profile. Agriculture M1 and M2 report uncertainty
in people and hectares respectively. See docs/nso-estimates.md for provenance.
"""

from __future__ import annotations

import csv
import math
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "snapshots" / "nso"
POVERTY = "poverty_2023"
SURVEY = "poverty_survey_2022_23"
FARMS = "agriculture_2021_22"
LOCAL = "agriculture_local_2021_22"
HEADERS = {
    POVERTY: (
        "pcode level serial province district area headcount_pct gap_pct severity_pct "
        "estimated_poor headcount_mse gap_mse severity_mse reference_population"
    ),
    SURVEY: "pcode area headcount_pct low_95 high_95 sample_households",
    LOCAL: (
        "pcode serial district area farm_population people_se people_low people_high people_rse "
        "area_ha area_se area_low area_high area_rse"
    ),
    FARMS: "pcode area holdings wet_ha dry_ha area_ha parcels parcels_per_holding",
}
TEXT = {"pcode", "area", "district", "province", "level"}
INTEGERS = {"serial", "estimated_poor", "reference_population", "holdings", "parcels",
            "farm_population", "sample_households"}
COUNTS = {POVERTY: {6: 77, 9: 753}, SURVEY: {2: 1, 4: 7}, LOCAL: {9: 753},
          FARMS: {2: 1, 4: 7, 6: 77}}


def read_table(name: str, root: Path) -> dict[str, dict]:
    rows = {}
    with (root / f"{name}.csv").open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != HEADERS[name].split():
            raise ValueError(f"{name}: unexpected schema")
        for line, raw in enumerate(reader, 2):
            code = raw["pcode"]
            if None in raw or not all(raw.values()) or code in rows:
                raise ValueError(f"{name}:{line}: missing, extra or duplicate field or place")
            row = {}
            for key, value in raw.items():
                if key in TEXT:
                    row[key] = value
                    continue
                number = int(value) if key in INTEGERS else float(value)
                if not math.isfinite(number) or number < 0:
                    raise ValueError(f"{code}: invalid {key}")
                row[key] = number
            rows[code] = row
    if Counter(map(len, rows)) != COUNTS[name]:
        raise ValueError(f"{name}: incomplete geographic coverage")
    return rows


def validate_poverty(row: dict) -> None:
    code = row["pcode"]
    population = row["reference_population"]
    rate = row["headcount_pct"]
    if row["level"] != ("district" if len(code) == 6 else "local"):
        raise ValueError(f"{code}: wrong poverty geography")
    if not 0 <= row["severity_pct"] <= row["gap_pct"] <= rate <= 100:
        raise ValueError(f"{code}: invalid poverty measures")
    if not population or not row["headcount_mse"] or row["estimated_poor"] > population:
        raise ValueError(f"{code}: missing population or uncertainty")
    # Rates are rounded to 0.01 percentage point and counts to one person.
    if abs(population * rate / 100 - row["estimated_poor"]) > population * 0.00005 + 0.5:
        raise ValueError(f"{code}: headcount and population disagree")


def validate_survey(rows: dict[str, dict]) -> None:
    """Table 1: the survey's own rates, for Nepal and the seven provinces."""
    for code, row in rows.items():
        rate, low, high = (row[k] for k in ("headcount_pct", "low_95", "high_95"))
        # The interval is symmetric and each figure is rounded to 0.01.
        if not low < rate < high or abs((low + high) / 2 - rate) > 0.0101:
            raise ValueError(f"{code}: check survey interval")
    sampled = sum(r["sample_households"] for c, r in rows.items() if len(c) == 4)
    if sampled != rows["NP"]["sample_households"]:
        raise ValueError("Survey households do not sum to the national sample")


def validate_interval(row: dict, value: str, prefix: str) -> None:
    v = row[value]
    se, low, high, rse = (row[f"{prefix}_{s}"] for s in ("se", "low", "high", "rse"))
    # The estimates, SEs and bounds were independently rounded to whole units.
    if (
        not low <= v <= high
        or not se
        or not v
        or abs((high + low) / 2 - v) > 1
        or abs((high - low) / 2 - 1.96 * se) > 2
        or abs(se / v - rse) > 0.00051 + 0.55 / v
    ):
        raise ValueError(f"{row['pcode']}: check {prefix} interval")


def validate_batch(batch: dict[str, dict]) -> None:
    poverty, farms, local = (batch[k] for k in (POVERTY, FARMS, LOCAL))
    validate_survey(batch[SURVEY])
    districts = {p for p in farms if len(p) == 6}
    if set(poverty) != districts | set(local) or {p[:6] for p in local} != districts:
        raise ValueError("Poverty and agriculture geography sets differ")
    for codes in (districts, local):
        if {poverty[c]["serial"] for c in codes} != set(range(1, len(codes) + 1)):
            raise ValueError("Poverty serials missing or repeated")
    for row in poverty.values():
        validate_poverty(row)
    totals = defaultdict(float)
    for code, row in local.items():
        if row["serial"] != poverty[code]["serial"] or row["district"] != farms[code[:6]]["area"]:
            raise ValueError(f"{code}: mismatched local geography")
        validate_interval(row, "farm_population", "people")
        validate_interval(row, "area_ha", "area")
        totals[code[:6]] += row["area_ha"]
    sizes = Counter(p[:6] for p in local)
    for code, row in farms.items():
        if abs(row["wet_ha"] + row["dry_ha"] - row["area_ha"]) > 0.101:
            raise ValueError(f"{code}: wet and dry land do not reconcile")
        if not row["holdings"] or abs(
            row["parcels"] / row["holdings"] - row["parcels_per_holding"]
        ) > 0.051:
            raise ValueError(f"{code}: inconsistent fragmentation")
        if code in districts and abs(totals[code] - row["area_ha"]) > 0.5 * sizes[code] + 0.051:
            raise ValueError(f"{code}: municipal hectares do not reconcile")
    national = farms["NP"]
    if (national["holdings"], national["area_ha"], national["parcels"]) != (
        4_130_789, 2_218_409.9, 11_583_950
    ):
        raise ValueError("Unexpected national agriculture totals")
    for code in (c for c in farms if len(c) <= 4):
        children = [v for k, v in farms.items() if k.startswith(code) and len(k) == len(code) + 2]
        for field, precision in (("holdings", 1), ("parcels", 1), ("area_ha", 0.1)):
            error = abs(sum(c[field] for c in children) - farms[code][field])
            if not children or error > (len(children) + 1) * precision / 2 + 1e-6:
                raise ValueError(f"{code}: {field} do not reconcile")


def read_batch(root: Path = ROOT) -> dict[str, dict]:
    batch = {name: read_table(name, root) for name in HEADERS}
    validate_batch(batch)
    return batch


def nso_estimates_source():
    import dlt

    batch = read_batch()
    return [
        dlt.resource(list(rows.values()), name=name, write_disposition="replace",
                     primary_key="pcode")
        for name, rows in batch.items()
    ]
