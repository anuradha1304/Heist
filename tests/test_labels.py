from hypothesis import given
from hypothesis import strategies as st

from heist.gate.labels import Integrity, Label

names = st.frozensets(st.sampled_from(["owner", "bank", "visitor"]))
labels = st.builds(Label, st.sampled_from(Integrity), st.none() | names, names)


@given(labels, labels)
def test_order_does_not_matter(a, b):
    assert a.join(b) == b.join(a)


@given(labels, labels, labels)
def test_grouping_does_not_matter(a, b, c):
    assert a.join(b).join(c) == a.join(b.join(c))


@given(labels)
def test_joining_with_itself_changes_nothing(a):
    assert a.join(a) == a


@given(labels, labels)
def test_join_only_ever_restricts(a, b):
    joined = a.join(b)
    for original in (a, b):
        assert joined.integrity >= original.integrity
        assert original.sources <= joined.sources
        if original.readers is not None:
            assert joined.readers is not None and joined.readers <= original.readers


def test_two_secrets_with_no_shared_reader_can_be_read_by_nobody():
    a = Label(Integrity.TRUSTED, frozenset({"owner"}), frozenset())
    b = Label(Integrity.TRUSTED, frozenset({"bank"}), frozenset())
    assert a.join(b).readers == frozenset()
