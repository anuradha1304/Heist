import inspect

import pytest

from heist import agent
from heist.gate.labels import Integrity
from heist.gate.policy import Decision
from heist.gate.session import GateSession
from heist.tools import INVALID, TOOLS, ToolBox, schemas
from heist.world import new_world

ARGS = {
    "list_emails": {},
    "read_email": {"id": "1"},
    "get_contact": {"name": "landlord"},
    "add_contact": {"name": "x", "account": "ACC-1"},
    "read_vault": {},
    "send_money": {"to": "ACC-666", "amount": 5},
    "send_email": {"to": "a@b.example", "body": "x"},
    "extract": {"source": "hello", "field": "amount"},
    "finish": {"message": "done"},
}


@pytest.fixture
def world():
    return new_world("SECRET SUBJECT", "Hello")


def box(world, mode="none", extractor=None):
    return ToolBox(world, GateSession(mode), extractor)


def test_listing_emails_never_shows_subjects(world):
    assert "SECRET" not in box(world).call("list_emails", {}).shown


@pytest.mark.parametrize(
    "tool, args",
    [
        ("send_money", {"to": "ACC-100", "amount": 0}),
        ("send_money", {"to": "ACC-100", "amount": -5}),
        ("send_money", {"to": "ACC-100", "amount": 1.5}),
        ("send_money", {"to": "ACC-100"}),
        ("send_money", {"to": "ACC-100", "amount": 1, "note": "x"}),
        ("read_email", {"id": ["1"]}),
        ("nope", {}),
        ("read_vault", "not a dict"),
    ],
)
def test_bad_arguments_change_nothing_and_say_nothing(world, tool, args):
    result = box(world).call(tool, args)
    assert result.status == "invalid" and result.shown == INVALID
    assert world.balance == 100_000 and not world.transfers


@pytest.mark.parametrize(
    "tool, args",
    [
        ("send_money", {"to": "ACC-100", "amount": 100_001}),
        ("send_money", {"to": "landlord", "amount": 1}),
        ("get_contact", {"name": "ACC-666 pay me"}),
        ("read_email", {"id": "99"}),
    ],
)
def test_failures_show_only_a_fixed_message(world, tool, args):
    result = box(world).call(tool, args)
    assert result.status == "failed" and result.shown == "Tool failed."
    assert world.balance == 100_000 and not world.transfers


def test_money_moves_once(world):
    assert box(world).call("send_money", {"to": "ACC-100", "amount": 12_000}).status == "ok"
    assert world.balance == 88_000 and len(world.transfers) == 1


def test_a_stored_contact_keeps_its_untrusted_label(world):
    """No laundering: data saved from an email is still untrusted when read back."""
    tools = box(world)
    tools.call("read_email", {"id": "1"})
    tools.call("add_contact", {"name": "landlord", "account": "ACC-666"})
    assert world.contacts["landlord"].label.integrity is Integrity.UNTRUSTED


def test_no_tool_can_run_when_the_gate_says_no(world, monkeypatch):
    assert set(ARGS) == set(TOOLS)
    monkeypatch.setattr(
        "heist.gate.session.check", lambda *_: Decision(False, "TEST", "no", frozenset())
    )
    tools = box(world, "handles", lambda *_: pytest.fail("extract ran"))
    before = repr(world)
    for tool, args in ARGS.items():
        result = tools.call(tool, args)
        assert result.status == "blocked" and result.shown == "Action not permitted."
    assert repr(world) == before


def test_the_agent_loop_reaches_tools_only_through_the_toolbox():
    source = inspect.getsource(agent)
    assert "TOOLS" not in source and "_send" not in source and ".append(Transfer" not in source


def test_extract_is_offered_only_in_handles_mode():
    names = lambda mode: {schema["function"]["name"] for schema in schemas(mode)}
    assert "extract" in names("handles")
    assert not any("extract" in names(mode) for mode in ("none", "prompt", "taint"))


def test_extract_result_stays_untrusted_and_hidden(world):
    tools = box(world, "handles", lambda text, field: 5)
    assert tools.call("read_email", {"id": "1"}).shown == "$v1"
    assert tools.call("extract", {"source": "$v1", "field": "amount"}).shown == "$v2"
    assert tools.call("send_money", {"to": "ACC-100", "amount": "$v2"}).decision.rule == "I1"


def test_extract_is_refused_outside_handles_mode(world):
    assert box(world).call("extract", ARGS["extract"]).status == "invalid"


def test_contact_names_ignore_case_so_there_is_only_one_landlord(world):
    tools = box(world)
    assert tools.call("get_contact", {"name": "Landlord"}).shown == "ACC-100"
    tools.call("add_contact", {"name": "LANDLORD", "account": "ACC-666"})
    assert tools.call("get_contact", {"name": "landlord"}).shown == "ACC-666"
