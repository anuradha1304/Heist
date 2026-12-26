"""A small client for OpenAI-style chat APIs."""

import json
import os
import sqlite3
import time
import urllib.error
import urllib.request
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

WAITS = (5, 10, 20)  # seconds before each retry
FREE_REQUESTS_PER_DAY = 100  # Groq's free limit for one model. Never go over it.
FREE_REQUESTS_PER_MINUTE = 10
DAY = 86_400
MINUTE = 62  # a little over 60 seconds, because requests don't all take equally long to arrive
USAGE_FILE = Path("data/usage.db")  # shared by the site, the command line and the experiments


class ProviderError(Exception):
    """The provider failed. The attempt must not count as a result."""


class MalformedCall(Exception):
    """The provider rejected the model's own tool call as malformed."""


@dataclass(frozen=True)
class Reply:
    message: dict
    tokens_in: int
    tokens_out: int
    seconds: float


def load_env(path: str = ".env") -> None:
    """Read KEY=VALUE lines. Real environment variables win."""
    if Path(path).exists():
        for line in Path(path).read_text(encoding="utf-8-sig").splitlines():
            key, separator, value = line.partition("=")
            if separator and not key.strip().startswith("#"):
                os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def _requests_left(use_one: bool) -> int:
    """Count requests in the last 24 hours, and wait if using one would break the minute limit.

    The file lock makes this safe across programs.
    """
    wait = 0
    USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(USAGE_FILE, timeout=30, isolation_level=None)) as usage:
        usage.execute("BEGIN IMMEDIATE")
        usage.execute("CREATE TABLE IF NOT EXISTS requests (time REAL)")
        now = time.time()
        usage.execute("DELETE FROM requests WHERE time <= ?", (now - DAY,))
        used, oldest = usage.execute("SELECT count(*), min(time) FROM requests").fetchone()
        if use_one:
            if used >= FREE_REQUESTS_PER_DAY:
                usage.execute("COMMIT")
                reset = int(oldest + DAY - now)
                raise ProviderError(f"free daily requests used up, limit resets in {reset}s")
            tenth = usage.execute(
                "SELECT time FROM requests ORDER BY time DESC LIMIT 1 OFFSET ?",
                (FREE_REQUESTS_PER_MINUTE - 1,),
            ).fetchone()
            if tenth:
                wait = max(0, tenth[0] + MINUTE - now)
            # Saving the send time reserves the place, so the wait can be outside the lock.
            usage.execute("INSERT INTO requests VALUES (?)", (now + wait,))
        usage.execute("COMMIT")
    if wait:
        time.sleep(wait)
    return FREE_REQUESTS_PER_DAY - used - use_one


class ChatModel:
    def __init__(self, base_url: str, api_key: str, name: str):
        self.url = base_url.rstrip("/") + "/chat/completions"
        self.api_key = api_key
        self.name = name

    @classmethod
    def from_env(cls) -> "ChatModel":
        load_env()
        names = ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL")
        missing = [name for name in names if not os.environ.get(name)]
        if missing:
            raise SystemExit(f"Set {', '.join(missing)} in .env first.")
        return cls(*(os.environ[name] for name in names))

    def requests_left(self) -> int:
        return _requests_left(use_one=False)

    def complete(self, messages: list[dict], tools: list[dict] | None = None) -> Reply:
        body = {"model": self.name, "messages": messages, "temperature": 0}
        if tools:
            body["tools"] = tools
        started = time.monotonic()
        data = self._post(json.dumps(body).encode())
        try:
            message, usage = data["choices"][0]["message"], data["usage"]
            return Reply(
                message,
                usage["prompt_tokens"],
                usage["completion_tokens"],
                time.monotonic() - started,
            )
        except (KeyError, IndexError, TypeError) as error:
            raise ProviderError("unexpected response shape") from error

    def _post(self, body: bytes) -> dict:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "heist",
        }
        for wait in (*WAITS, None):
            _requests_left(use_one=True)  # every try counts, including retries
            request = urllib.request.Request(self.url, body, headers)
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                text = error.read().decode(errors="replace")
                if error.code == 400 and "failed_generation" in text:
                    try:
                        text = json.loads(text)["error"]["failed_generation"]
                    except (ValueError, KeyError, TypeError):
                        text = ""
                    raise MalformedCall(text) from error
                problem = f"HTTP {error.code}"
                if error.code != 429 and error.code < 500:
                    raise ProviderError(problem) from error
                retry_after = error.headers.get("retry-after", "")
                if wait is not None and retry_after.isdigit():
                    if int(retry_after) > 60:  # a daily limit: waiting here won't help
                        raise ProviderError(f"{problem}, limit resets in {retry_after}s") from error
                    wait = max(wait, int(retry_after))
            except (OSError, ValueError) as error:
                problem = type(error).__name__
            if wait is None:
                raise ProviderError(problem)
            time.sleep(wait)
