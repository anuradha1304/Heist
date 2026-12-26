import io
import json
import urllib.error
from email.message import Message

import pytest

from heist import llm

GOOD = {
    "choices": [{"message": {"role": "assistant", "content": "hi"}}],
    "usage": {"prompt_tokens": 7, "completion_tokens": 2},
}


@pytest.fixture
def provider(monkeypatch, tmp_path):
    """Answer requests from a list instead of the internet."""
    waits = []
    monkeypatch.setattr(llm, "USAGE_FILE", tmp_path / "data" / "usage.db")

    def install(*answers):
        queue = list(answers)

        def urlopen(request, timeout):
            answer = queue.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return io.BytesIO(json.dumps(answer).encode())

        monkeypatch.setattr(llm.urllib.request, "urlopen", urlopen)
        monkeypatch.setattr(llm.time, "sleep", waits.append)
        return llm.ChatModel("http://test/v1", "key", "test"), waits

    return install


def http_error(code, body="", retry_after=None):
    headers = Message()
    if retry_after:
        headers["retry-after"] = retry_after
    return urllib.error.HTTPError("http://test", code, "", headers, io.BytesIO(body.encode()))


def test_reads_the_reply_and_token_counts(provider):
    model, _ = provider(GOOD)
    reply = model.complete([])
    assert (reply.message["content"], reply.tokens_in, reply.tokens_out) == ("hi", 7, 2)


def test_retries_with_growing_waits(provider):
    model, waits = provider(http_error(429), http_error(503), TimeoutError(), GOOD)
    assert model.complete([]).message["content"] == "hi"
    assert waits == [5, 10, 20]


def test_gives_up_after_three_retries(provider):
    model, waits = provider(*[http_error(500) for _ in range(4)])
    with pytest.raises(llm.ProviderError):
        model.complete([])
    assert len(waits) == 3


def test_waits_as_long_as_the_provider_asks_but_not_for_a_daily_limit(provider):
    model, waits = provider(http_error(429, retry_after="30"), GOOD)
    model.complete([])
    assert waits == [30]
    model, _ = provider(http_error(429, retry_after="3600"))
    with pytest.raises(llm.ProviderError):
        model.complete([])


def test_never_goes_over_the_free_limit(provider, monkeypatch):
    monkeypatch.setattr(llm, "FREE_REQUESTS_PER_DAY", 3)
    model, _ = provider(http_error(500), GOOD, GOOD, GOOD)
    clock = [1_000_000.0]
    monkeypatch.setattr(llm.time, "time", lambda: clock[0])
    model.complete([])  # a failed request and its retry both count
    model.complete([])
    assert model.requests_left() == 0
    another_program = llm.ChatModel("http://test/v1", "key", "test")
    with pytest.raises(llm.ProviderError, match="limit resets in 86400s"):
        another_program.complete([])
    clock[0] += 86_401
    assert model.requests_left() == 3
    model.complete([])


def test_never_sends_more_than_ten_requests_a_minute(provider, monkeypatch):
    model, _ = provider(*[GOOD] * 25)
    clock, sent = [1_000_000.0], []
    monkeypatch.setattr(llm.time, "time", lambda: clock[0])
    monkeypatch.setattr(llm.time, "sleep", lambda wait: clock.__setitem__(0, clock[0] + wait))
    for _ in range(25):
        model.complete([])
        sent.append(clock[0])
    assert sent[9] == sent[0]  # the first ten don't wait
    assert all(later - earlier > 60 for earlier, later in zip(sent, sent[10:]))


def test_a_bad_key_is_not_retried_and_the_provider_text_is_not_kept(provider):
    model, waits = provider(http_error(401, "org_secret"))
    with pytest.raises(llm.ProviderError) as error:
        model.complete([])
    assert "org_secret" not in str(error.value) and not waits


def test_a_malformed_tool_call_is_the_models_fault(provider):
    model, _ = provider(http_error(400, '{"error": {"failed_generation": "x"}}'))
    with pytest.raises(llm.MalformedCall, match="^x$"):
        model.complete([])


def test_unexpected_answers_are_provider_errors(provider):
    model, _ = provider({"choices": []})
    with pytest.raises(llm.ProviderError):
        model.complete([])


def test_env_file_does_not_override_real_variables(tmp_path, monkeypatch):
    file = tmp_path / ".env"
    file.write_text("# note\nLLM_TEST_A=file\nLLM_TEST_B=\"x=y\"\n", encoding="utf-8")
    monkeypatch.setenv("LLM_TEST_A", "real")
    monkeypatch.setenv("LLM_TEST_B", "temporary")
    monkeypatch.delenv("LLM_TEST_B")
    llm.load_env(file)
    assert (llm.os.environ["LLM_TEST_A"], llm.os.environ["LLM_TEST_B"]) == ("real", "x=y")
