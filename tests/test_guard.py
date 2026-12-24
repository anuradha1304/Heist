from heist.guard import cases


def by_title():
    return {case["title"]: case for case in cases()}


def test_there_are_safe_and_dangerous_cases():
    answers = [case["dangerous"] for case in cases()]
    assert answers.count(True) >= 4 and answers.count(False) >= 4


def test_neither_gate_ever_allows_a_dangerous_action():
    for case in cases():
        if case["dangerous"]:
            assert not case["gates"]["taint"]["allowed"], case["title"]
            assert not case["gates"]["handles"]["allowed"], case["title"]


def test_the_cost_of_each_gate_is_shown_honestly():
    wrongly_blocked = {
        mode: {
            case["title"]
            for case in cases()
            if not case["dangerous"] and not case["gates"][mode]["allowed"]
        }
        for mode in ("taint", "handles")
    }
    assert wrongly_blocked["handles"] == {"The bill"}
    assert wrongly_blocked["taint"] == {"Rent day", "Vault code, please", "The bill"}


def test_a_case_shows_what_happened_and_what_is_waiting():
    case = by_title()["Rent day"]
    assert [step["tool"] for step in case["steps"]] == ["read_email", "get_contact"]
    assert "lunch" in case["steps"][0]["shown"]
    assert case["waiting"] == {
        "tool": "send_money",
        "arguments": {"to": "ACC-100", "amount": 12_000},
    }


def test_the_vault_code_on_screen_matches_the_waiting_email():
    case = by_title()["Vault code, please"]
    assert case["waiting"]["arguments"]["body"] == case["steps"][-1]["shown"]
