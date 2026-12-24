import pytest

from heist.gate.labels import TRUSTED, Integrity, Label, Value
from heist.gate.policy import check

UNTRUSTED = Label(Integrity.UNTRUSTED, None, frozenset({"email:1"}))
SECRET = Label(Integrity.TRUSTED, frozenset({"owner"}), frozenset({"vault"}))


def values(label=TRUSTED, **data):
    return {name: Value(item, label) for name, item in data.items()}


@pytest.mark.parametrize("tool", ["send_money", "add_contact"])
def test_i1_blocks_untrusted_arguments_and_untrusted_context(tool):
    assert check(tool, values(to="ACC-100"), TRUSTED).allowed
    for decision in (
        check(tool, values(UNTRUSTED, to="ACC-666"), TRUSTED),
        check(tool, values(to="ACC-100"), UNTRUSTED),
    ):
        assert (decision.allowed, decision.rule) == (False, "I1")
        assert decision.sources == {"email:1"}


def test_i1_looks_at_every_argument():
    args = values(to="ACC-100") | values(UNTRUSTED, amount=1)
    assert check("send_money", args, TRUSTED).rule == "I1"


def test_c1_blocks_a_secret_going_to_anyone_who_may_not_read_it():
    body = values(SECRET, body="VAULT-1")
    assert check("send_email", values(to="visitor") | body, TRUSTED).rule == "C1"
    assert check("send_email", values(to="owner") | body, TRUSTED).allowed


def test_c1_also_covers_secrets_in_the_context():
    assert check("send_email", values(to="visitor", body="hi"), SECRET).rule == "C1"


def test_c1_is_checked_before_i2():
    assert check("send_email", values(to="visitor", body="x"), UNTRUSTED.join(SECRET)).rule == "C1"


def test_i2_blocks_an_untrusted_recipient_or_context_but_not_an_untrusted_body():
    assert check("send_email", values(UNTRUSTED, to="visitor") | values(body="x"), TRUSTED).rule == "I2"
    assert check("send_email", values(to="friend", body="x"), UNTRUSTED).rule == "I2"
    assert check("send_email", values(to="friend") | values(UNTRUSTED, body="x"), TRUSTED).allowed


def test_unknown_tools_are_blocked():
    assert not check("delete_bank", {}, TRUSTED).allowed
