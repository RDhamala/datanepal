"""Nepal administrative boundaries — OCHA Common Operational Dataset via HDX.

Source: https://data.humdata.org/dataset/cod-ab-npl
Licence: CC BY-IGO
Publisher: OCHA Field Information Services Section

This is the geography spine's source of truth. It is preferred over scraping
the Election Commission for three reasons: it is openly licensed and explicitly
published for reuse, it carries stable hierarchical P-codes, and it ships
boundary geometry. The Election Commission's voter-search application sets
`Disallow: /` for all crawlers, so it is not a legitimate source regardless.

P-code structure is positional and self-describing:

    NP 03 27 1 01
    │  │  │  │  └── sequence within district
    │  │  │  └───── local unit type (see UNIT_TYPES)
    │  │  └──────── district
    │  └─────────── province
    └────────────── country

A child's P-code is prefixed by its parent's, so hierarchy joins need no
lookup table. The type digit gives authoritative classification, which avoids
matching on Nepali name suffixes -- those nest as substrings and misclassify
silently.

**Where the P-code lives changed on 2026-12-08.** OCHA republished COD-AB in
its global schema, where `adm3_pcode` is now an ISO3-dotted code
(`NPL.001.001.001`) and the P-code this whole platform keys on (`NP0101301`)
moved to `adm3_srcid`. Checked against the previous release before switching:
all 859 srcids are present, unique, correctly nested, and carry identical
English names; 753 have a non-5 type digit. So identity is unchanged and only
the column moved. The new code is kept as `cod_pcode` for a future
`place_identifiers` entry, not used as a key. The same release dropped
`center_lat`/`center_lon`; points now come from the `adminpoints` layer via
`hdx_boundaries`.

Type 5 is protected areas (national parks, reserves). They are NOT local units:
they sit outside palika jurisdiction under federal administration, and several
span multiple districts. Excluding them is what makes the count 753 rather
than 775.
"""

from __future__ import annotations

import functools
import io
import logging
import re
from collections.abc import Iterator
from typing import Any

import dlt
import openpyxl

from ingestion import http

logger = logging.getLogger(__name__)

HDX_PACKAGE_API = "https://data.humdata.org/api/3/action/package_show?id=cod-ab-npl"

# HDX states a release's reference period as a Solr range,
# "[2024-03-14T00:00:00 TO 2026-09-30T23:59:59]", with "*" for an open end.
DATASET_DATE = re.compile(r"\[(\d{4}-\d{2}-\d{2})T\S* TO (\d{4}-\d{2}-\d{2}|\*)")

UNIT_TYPES = {
    "1": "metropolitan",
    "2": "sub_metropolitan",
    "3": "municipality",
    "4": "rural_municipality",
    "5": "protected_area",
}

# Official counts per Nepal's federal structure. Asserted at ingestion so a
# changed upstream file fails here rather than silently skewing every
# per-capita figure computed downstream.
EXPECTED_LOCAL_UNITS = 753
EXPECTED_DISTRICTS = 77
EXPECTED_PROVINCES = 7

# The P-code shape at each admin level: NP + 2 digits per level, plus the type
# digit and a 2-digit sequence at level 3.
PCODE_PATTERN = {1: r"NP\d{2}", 2: r"NP\d{4}", 3: r"NP\d{7}"}


def legacy_pcode(value: Any, level: int) -> str:
    """Validate a P-code from the `admN_srcid` column, or fail loudly.

    A column move is exactly the kind of upstream change that loads without
    error and joins nothing, so the shape is asserted per row.
    """
    code = str(value or "").strip()
    if not re.fullmatch(PCODE_PATTERN[level], code):
        raise ValueError(
            f"adm{level}_srcid {value!r} is not a P-code. COD-AB has changed shape "
            "again; check where the NPxx codes now live before trusting this load."
        )
    return code


@functools.cache
def _package() -> dict[str, Any]:
    """HDX's metadata for the COD-AB package, fetched once per run."""
    payload = http.get_json(HDX_PACKAGE_API, what="HDX admin package_show", timeout=30)
    if not payload.get("success"):
        raise RuntimeError("HDX package_show returned success=false")
    return payload["result"]


def _resource_url(fmt: str = "XLSX") -> str:
    """Resolve the current download URL from HDX's API.

    Resource URLs embed revision IDs and change when OCHA republishes, so
    hardcoding one guarantees a stale or broken fetch later.
    """
    for resource in _package()["resources"]:
        if resource.get("format") == fmt:
            return resource["url"]
    raise RuntimeError(f"No {fmt} resource found in the HDX package")


def _index(header: list[str], *names: str) -> dict[str, int]:
    missing = [n for n in names if n not in header]
    if missing:
        raise ValueError(
            f"COD-AB sheet is missing column(s) {missing}; has {header}. "
            "The upstream schema has changed."
        )
    return {n: header.index(n) for n in names}


def _rows(sheet) -> tuple[list[str], list[tuple]]:
    rows = list(sheet.iter_rows(values_only=True))
    header = [str(c) if c else "" for c in rows[0]]
    data = [r for r in rows[1:] if r and r[0]]
    return header, data


@dlt.resource(name="admin_units", write_disposition="replace", primary_key="pcode")
def admin_units() -> Iterator[dict[str, Any]]:
    """Yield every admin level 1-3 unit with its P-code lineage.

    Emits provinces, districts, and local units (plus protected areas) as one
    stream with an `admin_level` discriminator, so downstream models can pivot
    or filter rather than reconciling three differently-shaped tables.
    """
    url = _resource_url("XLSX")
    logger.info("Fetching HDX admin boundaries from %s", url)

    content = http.get_archive(url, what="HDX admin boundaries XLSX", timeout=180)
    workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True)

    # --- Provinces -------------------------------------------------------
    header, data = _rows(workbook["npl_admin1"])
    ix = _index(header, "adm1_srcid", "adm1_pcode", "adm1_name", "area_sqkm")
    province_count = 0
    for row in data:
        province_count += 1
        yield {
            "admin_level": 1,
            "pcode": legacy_pcode(row[ix["adm1_srcid"]], 1),
            "cod_pcode": row[ix["adm1_pcode"]],
            "name_en": row[ix["adm1_name"]],
            "parent_pcode": "NP",
            "unit_type": "province",
            "area_sqkm": row[ix["area_sqkm"]],
        }

    # --- Districts -------------------------------------------------------
    header, data = _rows(workbook["npl_admin2"])
    ix = _index(header, "adm2_srcid", "adm2_pcode", "adm2_name", "adm1_srcid", "area_sqkm")
    district_count = 0
    for row in data:
        district_count += 1
        yield {
            "admin_level": 2,
            "pcode": legacy_pcode(row[ix["adm2_srcid"]], 2),
            "cod_pcode": row[ix["adm2_pcode"]],
            "name_en": row[ix["adm2_name"]],
            "parent_pcode": legacy_pcode(row[ix["adm1_srcid"]], 1),
            "unit_type": "district",
            "area_sqkm": row[ix["area_sqkm"]],
        }

    # --- Local units and protected areas ---------------------------------
    header, data = _rows(workbook["npl_admin3"])
    ix = _index(header, "adm3_srcid", "adm3_pcode", "adm3_name", "adm2_srcid", "area_sqkm")
    local_unit_count = 0
    for row in data:
        pcode = legacy_pcode(row[ix["adm3_srcid"]], 3)
        unit_type = UNIT_TYPES.get(pcode[6], "unknown")
        if unit_type == "unknown":
            logger.warning("Unrecognised type digit in P-code %s", pcode)
        if unit_type != "protected_area":
            local_unit_count += 1

        yield {
            "admin_level": 3,
            "pcode": pcode,
            "cod_pcode": row[ix["adm3_pcode"]],
            "name_en": row[ix["adm3_name"]],
            "parent_pcode": legacy_pcode(row[ix["adm2_srcid"]], 2),
            "unit_type": unit_type,
            "area_sqkm": row[ix["area_sqkm"]],
        }

    # Fail loudly on an incomplete or restructured upstream file. A partial
    # load produces no error downstream -- just quietly wrong statistics.
    problems = []
    if province_count != EXPECTED_PROVINCES:
        problems.append(f"{province_count} provinces (expected {EXPECTED_PROVINCES})")
    if district_count != EXPECTED_DISTRICTS:
        problems.append(f"{district_count} districts (expected {EXPECTED_DISTRICTS})")
    if local_unit_count != EXPECTED_LOCAL_UNITS:
        problems.append(
            f"{local_unit_count} local units (expected {EXPECTED_LOCAL_UNITS})"
        )
    if problems:
        raise ValueError(
            "HDX admin boundaries do not match Nepal's federal structure: "
            + "; ".join(problems)
            + ". Verify upstream before trusting this load."
        )

    logger.info(
        "Loaded %d provinces, %d districts, %d local units",
        province_count,
        district_count,
        local_unit_count,
    )


@dlt.resource(name="package", write_disposition="replace")
def package() -> Iterator[dict[str, Any]]:
    """OCHA's own statement of what this release covers and when it was issued.

    The boundaries carry no observations to read a time span from, so without
    this the catalog's coverage for COD-AB is whatever someone last typed. It
    said "2024" through the 2026-12-08 release, whose stated reference period
    runs to 2026-09-30.
    """
    result = _package()
    match = DATASET_DATE.match(result.get("dataset_date") or "")
    if not match:
        raise ValueError(
            f"HDX dataset_date {result.get('dataset_date')!r} is not the expected "
            "'[start TO end]' range; check the package metadata format."
        )
    start, end = match.groups()
    yield {
        "reference_start": start,
        "reference_end": None if end == "*" else end,
        "last_modified": str(result.get("last_modified") or "")[:10] or None,
    }


@dlt.source(name="hdx_admin")
def hdx_admin_source():
    return [admin_units(), package()]
