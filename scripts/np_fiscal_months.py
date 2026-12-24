"""Write transform/seeds/np_fiscal_months.csv: Nepal's fiscal-year months.

Nepal Rastra Bank reports monthly figures to the end of each Bikram Sambat
month ("mid-November" is the last day of Kartik), and those month ends move
by a day or two from year to year, so no Gregorian rule can date them. No
government notice lists them either. ADR-0023 therefore takes them from a
published Bikram Sambat calendar table -- the one the nepali-datetime package
ships -- and makes the build check it against every fiscal year the platform
dates from a government notice (transform/seeds/np_fiscal_years.csv):
assert_fiscal_months_agree_with_fiscal_years fails if any cited year's
Shrawan 1 or last day of Ashadh differs from this table's.

One row per month for each fiscal year in np_fiscal_years, plus the year
after the newest cited one, whose months the current NRB tables already
report. Run it again each July, after adding the new fiscal year's cited row:

    uv run --with nepali-datetime==1.0.8.5 python scripts/np_fiscal_months.py

It refuses to write if the calendar disagrees with a cited year.
"""

from __future__ import annotations

import csv
import datetime as dt
from importlib.metadata import version
from pathlib import Path

import nepali_datetime

ROOT = Path(__file__).resolve().parent.parent
FISCAL_YEARS = ROOT / "transform/seeds/np_fiscal_years.csv"
OUT = ROOT / "transform/seeds/np_fiscal_months.csv"
SHRAWAN = 4  # Bikram Sambat month number; the fiscal year starts on Shrawan 1


def month_start(bs_year: int, bs_month: int) -> dt.date:
    return nepali_datetime.date(bs_year, bs_month, 1).to_datetime_date()


def months(fy_start: int) -> list[tuple[int, dt.date, dt.date]]:
    """The twelve months of fiscal year fy_start/fy_start+1, Shrawan first."""
    starts = []
    for i in range(13):
        m = SHRAWAN + i
        starts.append(month_start(fy_start + (m - 1) // 12, (m - 1) % 12 + 1))
    return [(i + 1, starts[i], starts[i + 1] - dt.timedelta(days=1)) for i in range(12)]


def main() -> None:
    cited = list(csv.DictReader(FISCAL_YEARS.open()))
    labels = [r["fiscal_year"] for r in cited]
    newest = int(labels[-1][:4])
    rows = []
    for fy in [*labels, f"{newest + 1}/{(newest + 2) % 100:02d}"]:
        start = int(fy[:4])
        ms = months(start)
        row = next((r for r in cited if r["fiscal_year"] == fy), None)
        if row and (str(ms[0][1]), str(ms[-1][2])) != (row["period_start"], row["period_end"]):
            raise SystemExit(
                f"{fy}: calendar gives {ms[0][1]} to {ms[-1][2]}, the cited notice "
                f"{row['period_start']} to {row['period_end']}; not writing"
            )
        rows += [(fy, n, s, e) for n, s, e in ms]
    with OUT.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["fiscal_year", "month_number", "period_start", "period_end"])
        w.writerows(rows)
    print(f"wrote {len(rows)} months from nepali-datetime {version('nepali-datetime')} to {OUT}")


if __name__ == "__main__":
    main()
