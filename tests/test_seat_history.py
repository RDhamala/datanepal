import pytest

from scripts import seat_history as seats


def test_certified_result_overrides_raw_order():
    ranked = [
        (29863, "Rastriya Swatantra Party"), (10430, "Nepali Communist Party"),
        (9502, "Nepali Congress"),
    ]
    certified = [
        {"votes": "10430", "party_id": "party_2557", "elected": "true"},
        {"votes": "9502", "party_id": "party_2583", "elected": "false"},
    ]
    assert seats.reconcile("20-1", ranked, certified) == ranked[1:]
    with pytest.raises(ValueError, match="mismatch"):
        seats.reconcile("20-2", ranked, certified)
    with pytest.raises(ValueError, match="Review"):
        seats.reconcile("20-1", ranked[1:], certified)


def test_history_links_by_name_and_year_not_polygon_order(monkeypatch):
    places = {f"Test {n}": (str(n), str(n)) for n in range(165)}
    monkeypatch.setattr(seats, "spine", lambda: places)
    monkeypatch.setattr(seats, "official", lambda: {
        str(n): [
            {"votes": "6", "party_id": "party_2583", "elected": "true"},
            {"votes": "4", "elected": "false"},
        ] for n in range(165)
    })

    def results(source, year):
        return {
            (year + n, f"Test {n}"): [
                (4, "Other", "B", 10), (6, "Nepali Congress", "A", 10),
            ] for n in range(165)
        }

    monkeypatch.setattr(seats, "read_ballots", results)
    shapes = {(y, y + n): f"Test {n}" for y in (2017, 2022, 2026) for n in range(165)}
    rows = list(seats.history(None, shapes))
    assert len(rows) == 495
    assert rows[0]["previous_party_label"] is None
    assert rows[-1]["previous_party_label"] == "Nepali Congress"
    assert rows[-1]["margin_pp"] == 20
    assert rows[-1]["leaders"][0]["share_pct"] == 60
    shapes[2017, 2017] = "Wrong"
    with pytest.raises(ValueError, match="geography"):
        list(seats.history(None, shapes))
