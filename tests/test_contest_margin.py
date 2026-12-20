from ingestion.sources.ecn_hor import contest_margin


def test_independent_pool_is_never_a_candidate():
    rows = [
        {"SymbolID": 0, "TotalVoteReceived": 41},
        {"SymbolID": 2, "TotalVoteReceived": 70},
        {"SymbolID": 1, "TotalVoteReceived": 100},
        {"SymbolID": 0, "TotalVoteReceived": 65},
    ]
    assert contest_margin(rows) == (100, 30, "party_2")
    rows[0]["TotalVoteReceived"] = 90
    assert contest_margin(rows) == (100, 10, "independent")
    rows[0]["TotalVoteReceived"] = 120
    assert contest_margin(rows) == (120, 20, "party_1")
